// DESTINATION: niveau/src/render/leaderboard.ts
import { createCanvas, Image } from 'canvas';
import { ensureFonts } from './common';
import { PALETTE, drawAvatar, drawBackground, drawIcon, drawProgressBar, fetchAvatar, panel, text } from './theme';

export interface LeaderRowInput {
    /** Rang global, afin que les médailles restent réservées aux trois premières places. */
    position?: number;
    name: string;
    /** Valeur affichée à droite (« 12 500 starss »). */
    value: string;
    /** Sous-titre (« niveau 12 · Argent »). */
    sub?: string;
    /** 0-1, relatif au premier. */
    ratio: number;
    avatarUrl?: string | null;
}

export interface LeaderboardInput { title: string; accent: string; rows: LeaderRowInput[]; emptyText?: string; showProgressBar?: boolean }

const MEDAL_COLORS = ['#f1c40f', '#c0c0c0', '#cd7f32'];

export async function renderLeaderboard(d: LeaderboardInput): Promise<Buffer> {
    ensureFonts();
    const rowH = 66;
    const W = 1000, H = 130 + Math.max(1, d.rows.length) * rowH + 20;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);
    text(ctx, d.title.toUpperCase(), 50, 72, { size: 38, title: true });
    ctx.fillStyle = d.accent;
    ctx.fillRect(50, 90, 140, 5);

    if (!d.rows.length) {
        text(ctx, d.emptyText ?? 'Personne dans ce classement pour le moment.', 500, 230, { size: 24, color: PALETTE.muted, align: 'center' });
        return canvas.toBuffer('image/png');
    }
    const avatars: Array<Image | null> = await Promise.all(d.rows.map((r) => fetchAvatar(r.avatarUrl)));
    for (let i = 0; i < d.rows.length; i++) {
        const r = d.rows[i];
        const position = r.position ?? i + 1;
        const medalIndex = position - 1;
        const y = 120 + i * rowH;
        panel(ctx, 40, y, 920, rowH - 8, { r: 18, fill: medalIndex < MEDAL_COLORS.length ? `${MEDAL_COLORS[medalIndex]}18` : PALETTE.panel });
        // rang / médaille
        const medal = medalIndex < MEDAL_COLORS.length ? await drawIcon(ctx, `icon-medal-${position}`, 82, y + 29, 44) : false;
        if (!medal) {
            ctx.fillStyle = medalIndex < MEDAL_COLORS.length ? MEDAL_COLORS[medalIndex] : '#ffffff22';
            ctx.beginPath(); ctx.arc(82, y + 29, 20, 0, Math.PI * 2); ctx.fill();
            text(ctx, String(position), 82, y + 37, { size: 22, title: true, color: medalIndex < MEDAL_COLORS.length ? '#10131c' : PALETTE.ink, align: 'center' });
        }
        drawAvatar(ctx, avatars[i], 150, y + 29, 22, medalIndex < MEDAL_COLORS.length ? MEDAL_COLORS[medalIndex] : '#ffffff44');
        text(ctx, r.name, 190, y + 27, { size: 22, bold: true, maxWidth: 360 });
        if (r.sub) text(ctx, r.sub, 190, y + 48, { size: 15, color: PALETTE.muted, maxWidth: 360 });
        if (d.showProgressBar !== false) {
            drawProgressBar(ctx, { x: 570, y: y + 22, w: 190, h: 14, ratio: r.ratio, from: d.accent, to: '#ffffff' });
        }
        text(ctx, r.value, 940, y + 37, { size: 21, bold: true, align: 'right' });
    }
    return canvas.toBuffer('image/png');
}