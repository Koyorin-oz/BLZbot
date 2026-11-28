// DESTINATION: niveau/src/commands/groupes/groupe.ts
import { ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import {
    MAX_GROUP_SIZE, addMember, createGroup, disbandGroup, getGroupInfo, getGroupOfUser, kickMember, leaveGroup,
} from '../../services/groups';
import { getUser } from '../../services/users';
import { COLORS, card, fail, ok, row, v2, v2Edit } from '../../ui/containers';
import { progressBar } from '../../utils/discord';
import { fmt } from '../../utils/time';

const PREFIX = 'grp:';
const INVITE_TTL_MS = 10 * 60_000;

export const data = new SlashCommandBuilder()
    .setName('groupe')
    .setDescription('Crée et gère ton groupe (4 membres max).')
    .addSubcommand((s) => s.setName('creer').setDescription('Créer un groupe').addStringOption((o) => o.setName('nom').setDescription('Nom du groupe (3 à 24 caractères)').setRequired(true).setMinLength(3).setMaxLength(24)))
    .addSubcommand((s) => s.setName('inviter').setDescription('Inviter un membre dans ton groupe').addUserOption((o) => o.setName('membre').setDescription('Le joueur à inviter').setRequired(true)))
    .addSubcommand((s) => s.setName('quitter').setDescription('Quitter ton groupe'))
    .addSubcommand((s) => s.setName('exclure').setDescription('Exclure un membre (créateur uniquement)').addUserOption((o) => o.setName('membre').setDescription('Le membre à exclure').setRequired(true)))
    .addSubcommand((s) => s.setName('dissoudre').setDescription('Dissoudre le groupe (créateur uniquement)'))
    .addSubcommand((s) => s.setName('info').setDescription('Voir un groupe').addUserOption((o) => o.setName('membre').setDescription('Groupe de ce joueur (par défaut : le tien)')));

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const uid = interaction.user.id;
    getUser(uid, interaction.user.username);
    const sub = interaction.options.getSubcommand();
    const reply = (p: unknown) => interaction.reply(p as never);

    switch (sub) {
        case 'creer': {
            const name = interaction.options.getString('nom', true).trim();
            const res = createGroup(uid, name);
            await reply(res.ok ? ok(`Groupe **${name}** créé ! Invite jusqu’à 3 membres avec \`/groupe inviter\`.`, { ephemeral: false }) : fail(res.error));
            return;
        }
        case 'inviter': {
            const target = interaction.options.getUser('membre', true);
            const g = getGroupOfUser(uid);
            if (!g || g.owner_id !== uid) { await reply(fail('Seul le créateur d’un groupe peut inviter.')); return; }
            if (target.bot || target.id === uid) { await reply(fail('Invitation impossible.')); return; }
            if (getGroupOfUser(target.id)) { await reply(fail('Ce joueur est déjà dans un groupe.')); return; }
            const info = getGroupInfo(g.id)!;
            if (info.members.length >= MAX_GROUP_SIZE) { await reply(fail(`Ton groupe est plein (${MAX_GROUP_SIZE} max).`)); return; }
            await reply(v2(card({
                title: '👥 Invitation de groupe',
                description: `<@${target.id}>, **${interaction.user.username}** t’invite à rejoindre le groupe **${g.name}** (niveau ${info.level}).\nInvitation valable 10 minutes.`,
                color: COLORS.group,
                rows: [row(
                    new ButtonBuilder().setCustomId(`${PREFIX}accept:${g.id}:${target.id}`).setLabel('Rejoindre').setStyle(ButtonStyle.Success),
                    new ButtonBuilder().setCustomId(`${PREFIX}decline:${g.id}:${target.id}`).setLabel('Refuser').setStyle(ButtonStyle.Danger),
                )] as never,
            }), { mentions: [target.id] }));
            return;
        }
        case 'quitter': {
            const res = leaveGroup(uid);
            await reply(res.ok ? ok(res.value === 'disbanded' ? '👋 Tu étais seul : le groupe est dissous.' : '👋 Tu as quitté ton groupe. Tu gardes tes TP personnels.', { ephemeral: false }) : fail(res.error));
            return;
        }
        case 'exclure': {
            const target = interaction.options.getUser('membre', true);
            const res = kickMember(uid, target.id);
            await reply(res.ok ? ok(`🚪 <@${target.id}> a été exclu du groupe.`, { ephemeral: false }) : fail(res.error));
            return;
        }
        case 'dissoudre': {
            const res = disbandGroup(uid);
            await reply(res.ok ? ok('💥 Groupe dissous.', { ephemeral: false }) : fail(res.error));
            return;
        }
        case 'info': {
            const target = interaction.options.getUser('membre') ?? interaction.user;
            const g = getGroupOfUser(target.id);
            if (!g) { await reply(fail(target.id === uid ? 'Tu n’es dans aucun groupe. Crée-en un avec `/groupe creer` !' : 'Ce joueur n’est dans aucun groupe.')); return; }
            const info = getGroupInfo(g.id)!;
            await reply(v2(card({
                title: `👥 ${info.name} — niveau ${info.level}`,
                description: `${progressBar(info.next ? info.into / info.next : 1, 16)} ${info.next ? `${fmt(info.into)} / ${fmt(info.next)} TP` : 'Niveau maximum !'}\nTotal : **${fmt(info.totalTp)} TP** · Bonus : **+${info.level} %** XP et starss`,
                color: COLORS.group,
                fields: [{ name: `Membres (${info.members.length}/${MAX_GROUP_SIZE})`, value: info.members.map((m) => `${m.user_id === info.owner_id ? '👑 Créateur' : '• Membre'} — <@${m.user_id}> : **${fmt(m.tp)} TP**`).join('\n') }],
            })));
        }
    }
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    const [, action, groupId, inviteeId] = interaction.customId.split(':');
    if (interaction.user.id !== inviteeId) { await interaction.reply(fail('Cette invitation ne t’est pas destinée.') as never); return; }
    if (Date.now() - interaction.message.createdTimestamp > INVITE_TTL_MS) {
        await interaction.update(v2Edit(card({ description: '⌛ Invitation expirée.', color: COLORS.grey })) as never);
        return;
    }
    if (action === 'decline') {
        await interaction.update(v2Edit(card({ description: `🚫 <@${interaction.user.id}> a refusé l’invitation.`, color: COLORS.grey })) as never);
        return;
    }
    getUser(interaction.user.id, interaction.user.username);
    const res = addMember(Number(groupId), interaction.user.id);
    await interaction.update(v2Edit(card({
        description: res.ok ? `🎉 <@${interaction.user.id}> a rejoint le groupe !` : `❌ ${res.error}`,
        color: res.ok ? COLORS.ok : COLORS.error,
    })) as never);
}
