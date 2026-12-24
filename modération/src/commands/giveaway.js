'use strict';

const crypto = require('crypto');
const {
    AttachmentBuilder,
    SlashCommandBuilder,
} = require('discord.js');
const CONFIG = require('../config');
const giveawayService = require('../modules/giveaways');
const { buildGiveawayMessage } = require('../utils/giveaway-presentation');
const { parseGiveawayEndTime } = require('../utils/giveaway-time');

const MAX_REWARD_LENGTH = 100;

function messageIdFromInput(input, guildId) {
    const link = input.match(/discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/i);
    if (link) {
        if (link[1] !== guildId) {
            throw new Error('Le lien doit pointer vers un message de ce serveur.');
        }
        return link[3];
    }
    if (/^\d{16,22}$/.test(input)) return input;
    throw new Error('Indique un ID de message ou un lien Discord complet.');
}

function cleanImageName(name, giveawayId) {
    const extension = name.match(/\.[a-z0-9]{1,8}$/i)?.[0] || '.png';
    const baseName = name
        .replace(/\.[a-z0-9]{1,8}$/i, '')
        .normalize('NFKD')
        .replace(/[^\w-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 50) || 'image';
    return `giveaway-${giveawayId}-${baseName}${extension}`;
}

function rewardLength(value) {
    return [...value].length;
}

async function requireStaff(interaction) {
    const member = await interaction.guild.members.fetch(interaction.user.id);
    return member.roles.cache.has(CONFIG.STAFF_ROLE_ID);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('giveaway')
        .setDescription('Créer ou terminer un giveaway')
        .addSubcommand((subcommand) => subcommand
            .setName('start')
            .setDescription('Lancer un giveaway dans ce salon')
            .addStringOption((option) => option
                .setName('duree')
                .setDescription('Durée/date de fin, ex. 1w, 1 semaine ou 14 janvier 2027 à 17h')
                .setRequired(true)
                .setMaxLength(100))
            .addIntegerOption((option) => option
                .setName('gagnants')
                .setDescription('Nombre de gagnants (1 à 25)')
                .setRequired(true)
                .setMinValue(1)
                .setMaxValue(25))
            .addStringOption((option) => option
                .setName('recompense')
                .setDescription('Récompense du giveaway (100 caractères maximum)')
                .setRequired(true)
                .setMaxLength(100))
            .addStringOption((option) => option
                .setName('type')
                .setDescription('Qui lance le giveaway ?')
                .setRequired(true)
                .addChoices(
                    { name: 'Lancé par le serveur', value: 'server' },
                    { name: 'Lancé par une personne', value: 'person' },
                ))
            .addAttachmentOption((option) => option
                .setName('image')
                .setDescription('Image affichée en haut à droite (facultative)')
                .setRequired(false))
            .addRoleOption((option) => option
                .setName('role_requis')
                .setDescription('Rôle nécessaire pour participer')
                .setRequired(false))
            .addUserOption((option) => option
                .setName('hosted')
                .setDescription('Personne affichée comme organisateur (par défaut : toi)')
                .setRequired(false)))
        .addSubcommand((subcommand) => subcommand
            .setName('end')
            .setDescription('Terminer un giveaway et tirer ses gagnants')
            .addStringOption((option) => option
                .setName('message')
                .setDescription('ID ou lien du message du giveaway')
                .setRequired(true)
                .setMaxLength(100))),

    async execute(interaction) {
        if (!interaction.guild || !interaction.guildId) {
            return interaction.reply({ content: '❌ Cette commande doit être utilisée dans un serveur.', ephemeral: true });
        }

        if (!await requireStaff(interaction)) {
            return interaction.reply({ content: '❌ Cette commande est réservée au staff.', ephemeral: true });
        }

        const subcommand = interaction.options.getSubcommand();
        if (subcommand === 'start') {
            return startGiveaway(interaction);
        }
        if (subcommand === 'end') {
            return endGiveaway(interaction);
        }
        return interaction.reply({ content: '❌ Sous-commande inconnue.', ephemeral: true });
    },
};

async function startGiveaway(interaction) {
    const durationInput = interaction.options.getString('duree', true);
    let endsAt;
    try {
        endsAt = parseGiveawayEndTime(durationInput);
    } catch (error) {
        return interaction.reply({ content: `❌ ${error.message}`, ephemeral: true });
    }

    const hostType = interaction.options.getString('type', true);
    const selectedHost = interaction.options.getUser('hosted');
    if (hostType === 'server' && selectedHost) {
        return interaction.reply({
            content: '❌ L’option `hosted` ne s’utilise qu’avec le type « Lancé par une personne ».',
            ephemeral: true,
        });
    }
    const host = hostType === 'server' ? null : (selectedHost || interaction.user);
    if (host?.bot) {
        return interaction.reply({ content: '❌ Un bot ne peut pas être l’organisateur affiché.', ephemeral: true });
    }
    const reward = interaction.options.getString('recompense', true).trim();
    if (!reward || rewardLength(reward) > MAX_REWARD_LENGTH) {
        return interaction.reply({
            content: `❌ La récompense doit contenir entre 1 et ${MAX_REWARD_LENGTH} caractères.`,
            ephemeral: true,
        });
    }

    const image = interaction.options.getAttachment('image');
    if (image && !image.contentType?.startsWith('image/')) {
        return interaction.reply({ content: '❌ Le fichier fourni doit être une image.', ephemeral: true });
    }
    const role = interaction.options.getRole('role_requis');
    if (role && !interaction.guild.roles.cache.has(role.id)) {
        return interaction.reply({ content: '❌ Le rôle choisi n’existe plus sur ce serveur.', ephemeral: true });
    }
    if (!interaction.channel?.isTextBased() || !interaction.channel.send) {
        return interaction.reply({ content: '❌ Impossible de publier un giveaway dans ce salon.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    const giveawayId = crypto.randomBytes(6).toString('hex');
    const imageName = image ? cleanImageName(image.name, giveawayId) : null;
    const giveaway = {
        id: giveawayId,
        guild_id: interaction.guildId,
        channel_id: interaction.channelId,
        message_id: '',
        host_type: hostType,
        host_id: host?.id || null,
        reward,
        ends_at: endsAt,
        winner_count: interaction.options.getInteger('gagnants', true),
        role_id: role?.id || null,
        image_name: imageName,
    };

    let message;
    try {
        const payload = buildGiveawayMessage(giveaway, 0, {
            imageUrl: imageName ? `attachment://${imageName}` : undefined,
        });
        if (image) {
            payload.files = [new AttachmentBuilder(image.url, { name: imageName })];
        }
        message = await interaction.channel.send(payload);
        giveaway.message_id = message.id;
        giveawayService.recordGiveaway(giveaway);
        await interaction.editReply({
            content: `✅ Giveaway publié : ${message.url}`,
        });
    } catch (error) {
        console.error('[Giveaway] Création impossible:', error);
        if (message?.deletable) {
            await message.delete('Échec de sauvegarde du giveaway').catch((deleteError) => {
                console.error('[Giveaway] Nettoyage du message impossible:', deleteError);
            });
        }
        await interaction.editReply({
            content: '❌ Impossible de créer le giveaway. Vérifie les permissions du bot dans ce salon.',
        });
    }
}

async function endGiveaway(interaction) {
    let messageId;
    try {
        messageId = messageIdFromInput(
            interaction.options.getString('message', true).trim().replace(/^<|>$/g, ''),
            interaction.guildId,
        );
    } catch (error) {
        return interaction.reply({ content: `❌ ${error.message}`, ephemeral: true });
    }

    const giveaway = giveawayService.findByMessageId(messageId, interaction.guildId);
    if (!giveaway) {
        return interaction.reply({ content: '❌ Aucun giveaway enregistré avec ce message.', ephemeral: true });
    }
    if (giveaway.status !== 'active' && giveaway.status !== 'ending') {
        return interaction.reply({ content: '❌ Ce giveaway est déjà terminé ou annulé.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });
    try {
        const finished = await giveawayService.finishGiveaway(giveaway.id, interaction.client);
        if (finished?.status !== 'ended') {
            return interaction.editReply({ content: '❌ Le giveaway n’a pas pu être terminé.' });
        }
        return interaction.editReply({
            content: `✅ Giveaway terminé et gagnant(s) annoncé(s) : https://discord.com/channels/${giveaway.guild_id}/${giveaway.channel_id}/${giveaway.message_id}`,
        });
    } catch (error) {
        console.error(`[Giveaway] Fin manuelle impossible (${giveaway.id}):`, error);
        return interaction.editReply({ content: '❌ Une erreur est survenue pendant le tirage.' });
    }
}
