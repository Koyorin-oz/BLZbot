const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    ContainerBuilder,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
} = require('discord.js');
const CONFIG = require('../config');
const ticketManager = require('../modules/tickets');
const { buildRolePingContent, getStaffRoleIdsForTier, tierLabel, tierPrefix } = require('../utils/ticket-access');

const REQUESTER_PERMISSIONS = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AttachFiles,
];

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ticketmod')
        .setDescription('Ouvrir un ticket de modération pour un membre')
        .addUserOption((option) =>
            option
                .setName('utilisateur')
                .setDescription('Membre pour lequel ouvrir le ticket')
                .setRequired(true),
        )
        .addStringOption((option) =>
            option
                .setName('type')
                .setDescription('Type de ticket à ouvrir')
                .setRequired(true)
                .addChoices(
                    { name: 'Ticket Admin', value: 'admin' },
                    { name: 'Ticket Modération', value: 'moderation' },
                ),
        ),

    async execute(interaction) {
        if (!interaction.guild || !interaction.guildId) {
            return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
        }

        const staffMember = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        if (!staffMember?.roles.cache.has(CONFIG.STAFF_ROLE_ID)) {
            return interaction.reply({ content: '❌ Cette commande est réservée au staff.', ephemeral: true });
        }
        if (!CONFIG.TICKETS?.ENABLED) {
            return interaction.reply({ content: '❌ Le système de tickets est désactivé.', ephemeral: true });
        }

        const targetUser = interaction.options.getUser('utilisateur', true);
        const tier = interaction.options.getString('type', true);
        if (tier !== 'admin' && tier !== 'moderation') {
            return interaction.reply({ content: '❌ Type de ticket invalide.', ephemeral: true });
        }
        if (targetUser.bot) {
            return interaction.reply({ content: '❌ Un ticket ne peut pas être ouvert pour un bot.', ephemeral: true });
        }

        await interaction.deferReply({ ephemeral: true });
        let channel = null;
        let ticketId = null;

        try {
            const target = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
            if (!target) {
                return interaction.editReply({ content: '❌ Cet utilisateur ne fait pas partie de ce serveur.' });
            }

            const configuredStaffRoleIds = getStaffRoleIdsForTier(CONFIG.TICKETS, tier);
            const missingRoleIds = configuredStaffRoleIds.filter((id) => !interaction.guild.roles.cache.has(id));
            for (const id of missingRoleIds) {
                console.warn(`[Tickets/ticketmod] Rôle ${id} (${tier}) absent sur ${interaction.guild.name}.`);
            }
            const staffRoleIds = configuredStaffRoleIds.filter((id) => interaction.guild.roles.cache.has(id));
            const botId = interaction.guild.members.me?.id;
            const permissionOverwrites = [
                { id: interaction.guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
                ...[...new Set([target.id, staffMember.id])].map((id) => ({ id, allow: REQUESTER_PERMISSIONS })),
                ...staffRoleIds.map((id) => ({ id, allow: REQUESTER_PERMISSIONS })),
            ];
            if (botId) permissionOverwrites.push({ id: botId, allow: REQUESTER_PERMISSIONS });
            const createOptions = {
                name: `ticket-${tierPrefix(tier)}-${target.user.username.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'utilisateur'}`,
                type: ChannelType.GuildText,
                permissionOverwrites,
                topic: `Ticket ${tierLabel(tier)} en cours de création.`,
            };
            const category = CONFIG.TICKETS.CATEGORY_ID
                ? interaction.guild.channels.cache.get(CONFIG.TICKETS.CATEGORY_ID)
                : null;
            if (category?.type === ChannelType.GuildCategory) createOptions.parent = category.id;

            channel = await interaction.guild.channels.create(createOptions);
            ticketId = ticketManager.createTicket(target.id, channel.id, { ticketType: tier });
            await channel.edit({
                name: `ticket-${tierPrefix(tier)}-${ticketId}`,
                topic: `Ticket ${tierLabel(tier)} — ouvert par ${interaction.user.tag} pour ${target.user.tag} (${target.id}) - TICKET_ID:${ticketId}`,
            });

            const staffPing = buildRolePingContent(staffRoleIds);
            const container = new ContainerBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`# Ticket ${tierLabel(tier)} #${ticketId}`),
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `Bonjour <@${target.id}>, <@${staffMember.id}> a ouvert un ticket **${tierLabel(tier)}** pour toi.\n` +
                            'Explique ta demande ici afin que l’équipe puisse t’aider.',
                    ),
                );
            if (staffPing) {
                container.addTextDisplayComponents(new TextDisplayBuilder().setContent(staffPing));
            }
            container.addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('ticket_close')
                        .setLabel('Fermer')
                        .setStyle(ButtonStyle.Danger),
                    ),
                );

            await channel.send({
                components: [container],
                flags: MessageFlags.IsComponentsV2,
                allowedMentions: { users: [...new Set([target.id, staffMember.id])], roles: staffRoleIds },
            });
            await interaction.editReply({ content: `✅ Ticket créé pour <@${target.id}> : ${channel}` });
        } catch (error) {
            console.error('[Tickets/ticketmod] Erreur de création:', error);
            if (ticketId) ticketManager.deleteTicket(ticketId);
            if (channel?.deletable) await channel.delete('Échec de création du ticket modération').catch((deleteError) => {
                console.error('[Tickets/ticketmod] Nettoyage du salon impossible:', deleteError.message || deleteError);
            });
            await interaction.editReply({ content: '❌ Une erreur est survenue lors de la création du ticket.' });
        }
    },
};
