// DESTINATION: niveau/src/render/profile.ts
import { createCanvas, loadImage } from 'canvas';
import { RANKS, xpCostOfLevel } from '../config/ranks';
import type { GroupInfo } from '../services/groups';
import type { CardRarity } from '../services/cards/catalog';
import type { OwnedCard } from '../services/cards/service';
import { effectiveStreak } from '../services/streak';
import { isBlocked } from '../services/progression';
import type { UserRow } from '../services/users';
import { fmt } from '../utils/time';
import { assetPath, FONT, drawRankEmblem, ensureFonts, fitText, roundRect, wrapLines } from './common';
import { drawBackground, drawIcon, fetchAvatar } from './theme';
import { drawCardPreview, drawCardTextWithEmojis } from './cards';

const W = 1000, H = 560;

export interface ProfileInput {
    user: UserRow;
    displayName: string;
    avatarUrl: string;
    group: GroupInfo | null;
    cards: OwnedCard[];
}

export async function renderProfile(p: ProfileInput): Promise<Buffer> {
    ensureFonts();
    const christmasTree = p.cards.some((item) => item.definition.title.includes('🎄'))
        ? await loadImage(assetPath('images', 'emoji', '1f384.svg'))
        : null;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const rank = RANKS[p.user.rank_index];

    // Fond : slug « bg-profile » (ou l'ancien blz_bg.png), sinon dégradé
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);
    const accent = ctx.createLinearGradient(0, 0, W, 0);
    accent.addColorStop(0, rank.color);
    accent.addColorStop(1, '#00000000');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 6);

    // ── Haut gauche : avatar + pseudo + streak ──
    const avatar = await fetchAvatar(p.avatarUrl);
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
    ctx.fillStyle = '#ffd166';
    ctx.font = FONT(20, true);
    const hasStarssIcon = await drawIcon(ctx, 'icon-starss', 219, 199, 26);
    ctx.fillText(`Starss : ${fmt(p.user.starss)}`, hasStarssIcon ? 240 : 207, 207);

    // ── Haut droite : emblème + nom du rang ──
    await drawRankEmblem(ctx, 830, 112, 120, { key: rank.key, color: rank.color, name: rank.name });
    ctx.textAlign = 'center';
    ctx.fillStyle = rank.color;
    ctx.font = FONT(30, true);
    ctx.fillText(rank.name, 830, 218);

    // ── Barre d'XP ──
    const blocked = isBlocked(p.user);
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

    // ── Bas droite : 3 cartes choisies ──
    ctx.fillStyle = '#ffffff10';
    roundRect(ctx, 400, boxY, 560, boxH, 20);
    ctx.fill();
    ctx.fillStyle = '#b8bfdc';
    ctx.font = FONT(18);
    ctx.fillText('CARTES', 422, boxY + 38);
    const rarityColors: Record<CardRarity, string> = {
        speciale: '#7ef9d4', legendaire: '#ffd166', mythique: '#e778ff',
        epique: '#a855f7', rare: '#3b82f6', commune: '#cbd5e1',
    };
    for (let i = 0; i < 3; i++) {
        const x = 422 + i * 176, y = boxY + 58, w = 164, h = 112;
        const selected = p.cards[i];
        const color = selected ? rarityColors[selected.definition.rarity] : '#ffffff22';
        const tile = ctx.createLinearGradient(x, y, x + w, y + h);
        tile.addColorStop(0, selected ? `${color}36` : '#ffffff0d');
        tile.addColorStop(1, '#080b14');
        ctx.fillStyle = tile;
        roundRect(ctx, x, y, w, h, 14);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.textAlign = 'center';
        if (!selected) {
            ctx.fillStyle = '#5a6088';
            ctx.font = FONT(36, true);
            ctx.fillText('+', x + w / 2, y + 68);
            continue;
        }
        ctx.fillStyle = '#ffffff';
        ctx.font = FONT(11, true);
        const titleLines = wrapLines(ctx, selected.definition.title, w - 12);
        if (titleLines.length > 2) titleLines[1] = fitText(ctx, `${titleLines[1]}…`, w - 12);
        const titleY = y + (titleLines.length === 1 ? 18 : 12);
        titleLines.slice(0, 2).forEach((line, row) => {
            if (christmasTree) drawCardTextWithEmojis(ctx, line, x + w / 2, titleY + row * 12, christmasTree);
            else ctx.fillText(line, x + w / 2, titleY + row * 12);
        });
        drawCardPreview(ctx, selected, x + 15, y + 30, w - 30, h - 34);
    }
    return canvas.toBuffer('image/png');
}