const { SlashCommandBuilder } = require('discord.js');
const staffPortal = require('../modules/staffPortal');
const staffCfg = require('../modules/staffPortal/config');

let isBotOwner = () => false;
try { ({ isBotOwner } = require('../utils/bot-owner')); } catch { /* optionnel */ }

/**
 * /rankup — modifie UNIQUEMENT le rôle d'équipe d'un membre (promotion, dégradation ou retrait).
 * Remplace l'ancien système de vote (conservé dans rankup-vote-ancien.js, désactivé).
 * Nécessite d'être connecté au BLZ Staff Portal et d'être admin (Développeur → Dictateur).
 */
module.exports = {
    data: new SlashCommandBuilder()
        .setName('rankup')
        .setDescription('Promouvoir ou dégrader un membre de l’équipe (rôles uniquement).')
        .setDefaultMemberPermissions(null)
        .addUserOption((o) => o.setName('utilisateur').setDescription('Le membre concerné').setRequired(true))
        .addStringOption((o) =>
            o.setName('rang')
                .setDescription('Le nouveau rôle')
                .setRequired(true)
                .addChoices(
                    ...staffCfg.LADDER.slice().reverse().map((r) => ({ name: r.label, value: r.key })),
                    { name: 'Retirer de l’équipe', value: 'none' },
                ),
        )
        .toJSON(),

    async execute(interaction) {
        await interaction.deferReply({ ephemeral: true });
        const reply = (content) => interaction.editReply({ content, allowedMentions: { parse: [] } });

        const denied = await staffPortal.gate.denyUnlessConnected(interaction);
        if (denied) return reply(denied.content);

        const owner = isBotOwner(interaction.user.id);
        const actor = owner ? { level: 99, tier: 'ADMIN' } : staffPortal.ranks.actorInfo(interaction.user.id);
        const targetUser = interaction.options.getUser('utilisateur');
        const rankValue = interaction.options.getString('rang');
        const newKey = rankValue === 'none' ? null : rankValue;
        const targetKey = staffPortal.ranks.stateRank(targetUser.id);

        const check = staffPortal.ranks.canChange({
            actorLevel: actor.level,
            actorTier: actor.tier,
            actorId: interaction.user.id,
            targetId: targetUser.id,
            targetLevel: staffPortal.ranks.levelOf(targetKey),
            newLevel: staffPortal.ranks.levelOf(newKey),
        });
        if (!check.ok) return reply(`❌ ${check.error}`);

        const result = await staffPortal.ranks.setRank(interaction.guild, targetUser.id, newKey, {
            actorId: interaction.user.id,
            source: '/rankup',
        });
        if (!result.ok) return reply(`❌ ${result.message}`);

        const up = staffPortal.ranks.levelOf(newKey) > staffPortal.ranks.levelOf(targetKey);
        const label = newKey ? staffCfg.byKey(newKey).label : 'aucun rôle';
        return reply(`${up ? '⬆️ Promotion' : '⬇️ Changement de rôle'} : <@${targetUser.id}> → **${label}**.`);
    },
};
