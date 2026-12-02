import { ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import db from '../../database/database';
import { bus } from '../../services/bus';
import { grantStarss } from '../../services/economy';
import { C4_COLS, C4_ROWS, Cell, c4ColumnFull, c4Drop, c4Winner, newConnect4, newTicTacToe, tttWinner } from '../../services/minigames';
import { shouldPing } from '../../services/settings';
import { addToColumn, getUser } from '../../services/users';
import { COLORS, card, fail, row, v2, v2Edit } from '../../ui/containers';
import { fmt } from '../../utils/time';
import { money } from '../_shared';

const PREFIX = 'mg:';
const INVITE_TTL_MS = 2 * 60_000;
const IDLE_TTL_MS = 3 * 60_000;

type GameKind = 'morpion' | 'puissance4';
interface Game { kind: GameKind; players: [string, string]; turn: 0 | 1; board: Cell[]; bet: number; last: number; started: boolean }
const games = new Map<string, Game>(); // clé = id du message

export const data = new SlashCommandBuilder()
    .setName('minijeu')
    .setDescription('Défie un membre au morpion ou au puissance 4 (mise optionnelle).')
    .addStringOption((o) => o.setName('jeu').setDescription('Le jeu').setRequired(true).addChoices({ name: 'Morpion', value: 'morpion' }, { name: 'Puissance 4', value: 'puissance4' }))
    .addUserOption((o) => o.setName('adversaire').setDescription('Ton adversaire').setRequired(true))
    .addIntegerOption((o) => o.setName('mise').setDescription('Mise en starss (0 = pour le plaisir)').setMinValue(0).setMaxValue(1_000_000));

const SYMBOL: Record<GameKind, [string, string]> = { morpion: ['❌', '⭕'], puissance4: ['🔴', '🟡'] };

function boardText(g: Game): string {
    if (g.kind === 'morpion') return '';
    let out = '';
    for (let r = 0; r < C4_ROWS; r++) {
        for (let c = 0; c < C4_COLS; c++) out += g.board[r * C4_COLS + c] === 0 ? '⚪' : SYMBOL.puissance4[g.board[r * C4_COLS + c] - 1];
        out += '\n';
    }
    return `${out}1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣`;
}

function header(g: Game, result: Cell | 'draw' | null): string {
    const [a, b] = g.players;
    const names = `${SYMBOL[g.kind][0]} <@${a}> **VS** ${SYMBOL[g.kind][1]} <@${b}>${g.bet ? ` · mise **${money(g.bet)}**` : ''}`;
    if (result === 'draw') return `${names}\n🤝 **Égalité !**`;
    if (result) return `${names}\n🏆 **<@${g.players[result - 1]}> gagne !**`;
    return `${names}\n▶️ Au tour de <@${g.players[g.turn]}> ${SYMBOL[g.kind][g.turn]}`;
}

function rows(g: Game, over: boolean) {
    if (g.kind === 'morpion') {
        return [0, 1, 2].map((r) => row(...[0, 1, 2].map((c) => {
            const i = r * 3 + c;
            const v = g.board[i];
            return new ButtonBuilder().setCustomId(`${PREFIX}m:${i}`).setLabel(v ? SYMBOL.morpion[v - 1] : '‎').setStyle(v === 1 ? ButtonStyle.Danger : v === 2 ? ButtonStyle.Primary : ButtonStyle.Secondary).setDisabled(over || v !== 0);
        })));
    }
    const mk = (c: number) => new ButtonBuilder().setCustomId(`${PREFIX}m:${c}`).setLabel(String(c + 1)).setStyle(ButtonStyle.Secondary).setDisabled(over || c4ColumnFull(g.board, c));
    return [row(...[0, 1, 2, 3].map(mk)), row(...[4, 5, 6].map(mk))];
}

function gameCard(g: Game, result: Cell | 'draw' | null, over: boolean, extra = '') {
    const body = [header(g, result), boardText(g), extra].filter(Boolean).join('\n');
    return card({ title: g.kind === 'morpion' ? '⭕ Morpion' : '🔴 Puissance 4', description: body, color: result ? COLORS.ok : COLORS.main, rows: rows(g, over) as never });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const kind = interaction.options.getString('jeu', true) as GameKind;
    const opp = interaction.options.getUser('adversaire', true);
    const bet = interaction.options.getInteger('mise') ?? 0;
    if (opp.bot || opp.id === interaction.user.id) { await interaction.reply(fail('Choisis un autre joueur (ni toi, ni un bot).') as never); return; }
    getUser(interaction.user.id, interaction.user.username);
    getUser(opp.id, opp.username);
    if (getUser(interaction.user.id).starss < bet) { await interaction.reply(fail('Tu n’as pas assez de starss pour cette mise.') as never); return; }

    await interaction.reply(v2(card({
        title: kind === 'morpion' ? '⭕ Défi — Morpion' : '🔴 Défi — Puissance 4',
        description: `<@${opp.id}>, **${interaction.user.username}** te défie${bet ? ` avec une mise de **${money(bet)}**` : ''} !`,
        color: COLORS.main,
        rows: [row(
            new ButtonBuilder().setCustomId(`${PREFIX}accept`).setLabel('Accepter').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`${PREFIX}decline`).setLabel('Refuser').setStyle(ButtonStyle.Danger),
        )] as never,
    }), { mentions: shouldPing(opp.id, 'notify_minigame_invite') ? [opp.id] : [] }) as never);
    const msg = await interaction.fetchReply();
    games.set(msg.id, { kind, players: [interaction.user.id, opp.id], turn: 0, board: kind === 'morpion' ? newTicTacToe() : newConnect4(), bet, last: Date.now(), started: false });
    setTimeout(() => {
        const g = games.get(msg.id);
        if (g && !g.started) { games.delete(msg.id); void interaction.editReply(v2Edit(card({ description: '⌛ Défi expiré.', color: COLORS.grey })) as never).catch(() => null); }
    }, INVITE_TTL_MS).unref();
}

function settle(g: Game, result: Cell | 'draw'): void {
    if (result === 'draw') return;
    const winner = g.players[result - 1];
    const loser = g.players[result === 1 ? 1 : 0];
    if (g.bet) {
        const taken = Math.min(g.bet, getUser(loser).starss);
        if (taken > 0) {
            db.prepare('UPDATE users SET starss = starss - ? WHERE id = ?').run(taken, loser);
            grantStarss(winner, taken);
        }
    }
    addToColumn(winner, 'minigames_won', 1);
    bus.emitT('minigameWin', { userId: winner });
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    const g = games.get(interaction.message.id);
    if (!g) { await interaction.reply(fail('Cette partie n’est plus active.') as never); return; }
    const action = interaction.customId.slice(PREFIX.length);

    if (!g.started) {
        if (interaction.user.id !== g.players[1]) { await interaction.reply(fail('Seul le joueur défié peut répondre.') as never); return; }
        if (action === 'decline') {
            games.delete(interaction.message.id);
            await interaction.update(v2Edit(card({ description: `🚫 <@${interaction.user.id}> a refusé le défi.`, color: COLORS.grey })) as never);
            return;
        }
        if (action !== 'accept') return;
        if (g.bet && (getUser(g.players[0]).starss < g.bet || getUser(g.players[1]).starss < g.bet)) {
            games.delete(interaction.message.id);
            await interaction.update(v2Edit(card({ description: `❌ Un des joueurs n’a plus ${fmt(g.bet)} starss : partie annulée.`, color: COLORS.error })) as never);
            return;
        }
        g.started = true; g.last = Date.now();
        await interaction.update(v2Edit(gameCard(g, null, false)) as never);
        scheduleIdle(interaction.message.id, interaction);
        return;
    }

    if (!action.startsWith('m:')) return;
    if (interaction.user.id !== g.players[g.turn]) { await interaction.reply(fail('Ce n’est pas ton tour.') as never); return; }
    const idx = Number(action.slice(2));
    let result: Cell | 'draw' | null;
    if (g.kind === 'morpion') {
        if (g.board[idx] !== 0) { await interaction.reply(fail('Case déjà prise.') as never); return; }
        g.board[idx] = (g.turn + 1) as Cell;
        result = tttWinner(g.board);
    } else {
        if (c4Drop(g.board, idx, (g.turn + 1) as 1 | 2) < 0) { await interaction.reply(fail('Colonne pleine.') as never); return; }
        result = c4Winner(g.board);
    }
    g.last = Date.now();
    if (result) {
        games.delete(interaction.message.id);
        settle(g, result);
        await interaction.update(v2Edit(gameCard(g, result, true)) as never);
        return;
    }
    g.turn = g.turn === 0 ? 1 : 0;
    await interaction.update(v2Edit(gameCard(g, null, false)) as never);
}

function scheduleIdle(messageId: string, interaction: ButtonInteraction): void {
    const timer = setInterval(() => {
        const g = games.get(messageId);
        if (!g) { clearInterval(timer); return; }
        if (Date.now() - g.last > IDLE_TTL_MS) {
            clearInterval(timer);
            games.delete(messageId);
            void interaction.message.edit(v2Edit(gameCard(g, null, true, '⌛ Partie abandonnée (inactivité) — aucune mise perdue.')) as never).catch(() => null);
        }
    }, 30_000);
    timer.unref();
}