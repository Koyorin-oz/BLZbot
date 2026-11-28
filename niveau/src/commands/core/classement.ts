// DESTINATION: niveau/src/commands/core/classement.ts
import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import db from '../../database/database';
import { RANKS } from '../../config/ranks';
import { topGroups } from '../../services/groups';
import { QUESTS } from '../../services/quests/definitions';
import { COLORS, card, v2 } from '../../ui/containers';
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

const MEDALS = ['🥇', '🥈', '🥉'];
const pos = (i: number): string => MEDALS[i] ?? `**${i + 1}.**`;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const type = interaction.options.getString('type', true);
    let title: string;
    let lines: string[];

    if (type === 'starss') {
        title = '💰 Classement starss';
        const rows = db.prepare('SELECT id, starss FROM users WHERE starss > 0 ORDER BY starss DESC LIMIT 10').all() as Array<{ id: string; starss: number }>;
        lines = rows.map((r, i) => `${pos(i)} <@${r.id}> — **${fmt(r.starss)}** starss`);
    } else if (type === 'progression') {
        title = '📈 Classement progression';
        const rows = db.prepare('SELECT id, level, rank_index FROM users WHERE level > 0 ORDER BY level DESC, xp DESC LIMIT 10').all() as Array<{ id: string; level: number; rank_index: number }>;
        lines = rows.map((r, i) => `${pos(i)} <@${r.id}> — niveau **${r.level}** (${RANKS[r.rank_index].name})`);
    } else if (type === 'groupes') {
        title = '👥 Classement des groupes';
        lines = topGroups(10).map((g, i) => `${pos(i)} **${g.name}** — niveau **${g.level}** · ${fmt(g.totalTp)} TP (${g.members.length}/4)`);
    } else {
        title = '📜 Classement quêtes';
        const rows = db.prepare('SELECT user_id, COUNT(*) AS c FROM quest_done GROUP BY user_id ORDER BY c DESC LIMIT 10').all() as Array<{ user_id: string; c: number }>;
        lines = rows.map((r, i) => `${pos(i)} <@${r.user_id}> — **${((r.c / QUESTS.length) * 100).toFixed(1)} %** (${r.c}/${QUESTS.length})`);
    }
    await interaction.reply(v2(card({ title, description: lines.join('\n') || 'Personne dans ce classement pour le moment.', color: COLORS.main })) as never);
}
