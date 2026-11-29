// DESTINATION: niveau/src/commands/core/classement.ts
import { AttachmentBuilder, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import db from '../../database/database';
import { RANKS } from '../../config/ranks';
import { topGroups } from '../../services/groups';
import { QUESTS } from '../../services/quests/definitions';
import { LeaderRowInput, renderLeaderboard } from '../../render/leaderboard';
import { COLORS, card, v2 } from '../../ui/containers';
import { userAvatars } from '../../utils/discord';
import { fmt } from '../../utils/time';

export const data = new SlashCommandBuilder()
    .setName('classement')
    .setDescription('Classements du serveur.')
    .addStringOption((o) => o.setName('type').setDescription('Quel classement ?').setRequired(true).addChoices(
        { name: 'Starss', value: 'starss' },
        { name: 'Progression (niveaux & rangs)', value: 'progression' },
        { name: 'Groupes', value: 'groupes' },
        { name: 'Quêtes', value: 'quetes' },
    ));

interface Entry { id?: string; name: string; value: string; sub?: string; weight: number }

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply();
    const type = interaction.options.getString('type', true);
    let title: string;
    let accent: string;
    let entries: Entry[];

    if (type === 'starss') {
        title = 'Classement starss'; accent = '#f1c40f';
        const rows = db.prepare('SELECT id, username, starss FROM users WHERE starss > 0 ORDER BY starss DESC LIMIT 10').all() as Array<{ id: string; username: string; starss: number }>;
        entries = rows.map((r) => ({ id: r.id, name: r.username, value: `${fmt(r.starss)} starss`, weight: r.starss }));
    } else if (type === 'progression') {
        title = 'Classement progression'; accent = '#5865f2';
        const rows = db.prepare('SELECT id, username, level, rank_index, xp FROM users WHERE level > 0 ORDER BY level DESC, xp DESC LIMIT 10').all() as Array<{ id: string; username: string; level: number; rank_index: number; xp: number }>;
        entries = rows.map((r) => ({ id: r.id, name: r.username, value: `Niv. ${r.level}`, sub: RANKS[r.rank_index].name, weight: r.level }));
    } else if (type === 'groupes') {
        title = 'Classement des groupes'; accent = '#3ba7a0';
        entries = topGroups(10).map((g) => ({ name: g.name, value: `Niv. ${g.level}`, sub: `${fmt(g.totalTp)} TP · ${g.members.length}/4 membres`, weight: g.level * 1_000_000 + g.totalTp }));
    } else {
        title = 'Classement quêtes'; accent = '#a855f7';
        const rows = db.prepare('SELECT d.user_id AS id, u.username AS username, COUNT(*) AS c FROM quest_done d LEFT JOIN users u ON u.id = d.user_id GROUP BY d.user_id ORDER BY c DESC LIMIT 10').all() as Array<{ id: string; username: string | null; c: number }>;
        entries = rows.map((r) => ({ id: r.id, name: r.username ?? 'Joueur', value: `${((r.c / QUESTS.length) * 100).toFixed(1)} %`, sub: `${r.c}/${QUESTS.length} quêtes`, weight: r.c }));
    }

    const avatars = await userAvatars(interaction.client, entries.flatMap((e) => (e.id ? [e.id] : [])));
    const max = Math.max(1, ...entries.map((e) => e.weight));
    const rows: LeaderRowInput[] = entries.map((e) => ({ name: e.name, value: e.value, sub: e.sub, ratio: e.weight / max, avatarUrl: e.id ? avatars.get(e.id) : null }));
    const png = await renderLeaderboard({ title, accent, rows });
    await interaction.editReply(v2(card({
        image: 'classement.png',
        imageAlt: `${title} : ${entries.map((e, i) => `${i + 1}. ${e.name} ${e.value}`).join(' ; ') || 'personne pour le moment'}`,
        color: COLORS.main,
    }), { files: [new AttachmentBuilder(png, { name: 'classement.png' })] }) as never);
}