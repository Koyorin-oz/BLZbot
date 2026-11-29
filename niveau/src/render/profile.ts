// DESTINATION: niveau/src/render/profile.ts
import { createCanvas, loadImage, Image } from 'canvas';
import { RANKS, isLastRank, rankMaxLevel, xpCostOfLevel } from '../config/ranks';
import type { GroupInfo } from '../services/groups';
import { QUEST_BY_KEY } from '../services/quests/definitions';
import { INDIVIDUAL_BY_KEY } from '../services/noel/config';
import { effectiveStreak } from '../services/streak';
import type { UserRow } from '../services/users';
import { fmt } from '../utils/time';
import { FONT, drawRankEmblem, ensureFonts, fitText, roundRect } from './common';
import { drawBackground, drawIcon } from './theme';

const W = 1000, H = 560;

/** Titre d'un succès affichable : quête classique (`c_salut`) ou succès Noël (`noel:msg50`). */
export function achievementTitle(key: string): string {
    if (key.startsWith('noel:')) return `🎄 ${INDIVIDUAL_BY_KEY.get(key.slice(5) as never)?.title ?? key}`;
    return QUEST_BY_KEY.get(key)?.title ?? key;
}

export interface ProfileInput {
    user: UserRow;
    displayName: string;
    avatarUrl: string;
    group: GroupInfo | null;
    achievements: string[]; // 0 à 3 clés
}

export async function renderProfile(p: ProfileInput): Promise<Buffer> {
    ensureFonts();
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const rank = RANKS[p.user.rank_index];

    // Fond : slug « bg-profile » (ou l'ancien blz_bg.png), sinon dégradé
    await drawBackground(ctx, W, H, 'bg-profile', ['#12141f', '#1d2036'], 0.45);
    const accent = ctx.createLinearGradient(0, 0, W, 0);
    accent.addColorStop(0, rank.color);
    accent.addColorStop(1, '#00000000');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 6);

    // ── Haut gauche : avatar + pseudo + streak ──
    let avatar: Image | null = null;
    try { avatar = await loadImage(p.avatarUrl); } catch { /* avatar indisponible */ }
    ctx.save();
    ctx.beginPath();
    ctx.arc(110, 110, 70, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (avatar) ctx.drawImage(avatar, 40, 40, 140, 140);
    else { ctx.fillStyle = '#2b2f4a'; ctx.fillRect(40, 40, 140, 140); }
    ctx.restore();
    ctx.lineWidth = 5;
    ctx.strokeStyle = rank.color;
    ctx.beginPath();
    ctx.arc(110, 110, 72, 0, Math.PI * 2);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = FONT(38, true);
    ctx.fillText(fitText(ctx, p.displayName, 470), 205, 98);
    const streak = effectiveStreak(p.user);
    ctx.font = FONT(22);
    ctx.fillStyle = '#ffb347';
    const hasFlame = await drawIcon(ctx, 'icon-streak', 219, 132, 30);
    ctx.fillText(`Streak : ${streak} jour${streak > 1 ? 's' : ''}`, hasFlame ? 240 : 207, 140);
    ctx.fillStyle = '#b8bfdc';
    ctx.fillText(`Record : ${p.user.streak_record} jour${p.user.streak_record > 1 ? 's' : ''}`, 207, 172);

    // ── Haut droite : emblème + nom du rang ──
    await drawRankEmblem(ctx, 830, 112, 120, { key: rank.key, color: rank.color, name: rank.name });
    ctx.textAlign = 'center';
    ctx.fillStyle = rank.color;
    ctx.font = FONT(30, true);
    ctx.fillText(rank.name, 830, 218);

    // ── Barre d'XP ──
    const blocked = !isLastRank(p.user.rank_index) && p.user.level >= rankMaxLevel(p.user.rank_index);
    const cost = xpCostOfLevel(p.user.level + 1);
    const ratio = blocked ? 1 : Math.min(1, p.user.xp / cost);
    const bx = 40, by = 276, bw = W - 80, bh = 34;
    ctx.fillStyle = '#ffffff14';
    roundRect(ctx, bx, by, bw, bh, 17);
    ctx.fill();
    const fill = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    fill.addColorStop(0, rank.color);
    fill.addColorStop(1, '#ffffff');
    ctx.fillStyle = fill;
    if (ratio > 0) {
        roundRect(ctx, bx, by, Math.max(bh, bw * ratio), bh, 17);
        ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = FONT(24, true);
    ctx.fillText(`Niveau ${p.user.level}`, bx, by - 12);
    ctx.textAlign = 'right';
    ctx.font = FONT(20);
    ctx.fillStyle = blocked ? '#ffd166' : '#b8bfdc';
    ctx.fillText(blocked ? 'Palier atteint — conditions requises pour passer au rang suivant' : `${fmt(p.user.xp)} / ${fmt(cost)} XP`, bx + bw, by - 12);

    // ── Bas gauche : groupe ──
    const boxY = 336, boxH = 190;
    ctx.fillStyle = '#ffffff10';
    roundRect(ctx, 40, boxY, 340, boxH, 20);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#b8bfdc';
    ctx.font = FONT(18);
    ctx.fillText('GROUPE', 62, boxY + 38);
    if (p.group) {
        ctx.fillStyle = '#ffffff';
        ctx.font = FONT(28, true);
        ctx.fillText(fitText(ctx, p.group.name, 290), 62, boxY + 90);
        ctx.fillStyle = '#7fe5d9';
        ctx.font = FONT(24);
        ctx.fillText(`Niveau ${p.group.level}`, 62, boxY + 128);
        ctx.fillStyle = '#b8bfdc';
        ctx.font = FONT(18);
        ctx.fillText(`${p.group.members.length}/4 membres · ${fmt(p.group.totalTp)} TP`, 62, boxY + 160);
    } else {
        ctx.fillStyle = '#8b92b8';
        ctx.font = FONT(24);
        ctx.fillText("N'est pas dans un groupe", 62, boxY + 100);
    }

    // ── Bas droite : 3 succès ──
    ctx.fillStyle = '#ffffff10';
    roundRect(ctx, 400, boxY, 560, boxH, 20);
    ctx.fill();
    ctx.fillStyle = '#b8bfdc';
    ctx.font = FONT(18);
    ctx.fillText('SUCCÈS', 422, boxY + 38);
    for (let i = 0; i < 3; i++) {
        const x = 422 + i * 176, y = boxY + 58, w = 164, h = 112;
        ctx.fillStyle = '#ffffff0d';
        roundRect(ctx, x, y, w, h, 14);
        ctx.fill();
        const key = p.achievements[i];
        ctx.textAlign = 'center';
        if (!key) {
            ctx.fillStyle = '#5a6088';
            ctx.font = FONT(36, true);
            ctx.fillText('+', x + w / 2, y + 68);
            continue;
        }
        const slug = key.startsWith('noel:') ? `ach-${key.slice(5)}` : `rarity-${QUEST_BY_KEY.get(key)?.rarity ?? 'commune'}`;
        const drawn = await drawIcon(ctx, slug, x + w / 2, y + 30, 40);
        if (!drawn) {
            ctx.fillStyle = '#ffd166';
            ctx.font = FONT(30, true);
            ctx.fillText('★', x + w / 2, y + 40);
        }
        ctx.fillStyle = '#ffffff';
        ctx.font = FONT(14);
        const words = achievementTitle(key).replace(/[^\p{L}\p{N}\s’'.,-]/gu, '').replace(/\s+/g, ' ').trim().split(' ');
        let line = '', row = 0;
        for (const word of words) {
            const t = line ? `${line} ${word}` : word;
            if (ctx.measureText(t).width > w - 16 && line) { ctx.fillText(line, x + w / 2, y + 62 + row * 17); line = word; row++; if (row > 2) break; } else line = t;
        }
        if (row <= 2) ctx.fillText(line, x + w / 2, y + 62 + row * 17);
    }
    return canvas.toBuffer('image/png');
}