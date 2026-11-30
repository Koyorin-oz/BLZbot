// DESTINATION: niveau/src/render/quests.ts
import { createCanvas } from 'canvas';
import { ensureFonts } from './common';
import { PALETTE, drawBackground, drawIcon, drawProgressBar, panel, text } from './theme';

export interface QuestRowInput {
    rarity: string;
    label: string;
    color: string;
    /** null = toutes les quêtes de la rareté sont terminées. */
    title: string | null;
    progress: number;
    goal: number;
    progressText: string;
    rewardText: string;
    done: number;
    total: number;
}

export interface QuestsCanvasInput { name: string; totalPct: number; totalDone: number; total: number; rows: QuestRowInput[] }

/** Menu Quêtes : progression globale + une ligne (vraie barre) par rareté. */
export async function renderQuests(d: QuestsCanvasInput): Promise<Buffer> {
    ensureFonts();
    const W = 1000, H = 190 + d.rows.length * 96 + 16;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);

    text(ctx, `QUÊTES DE ${d.name.toUpperCase()}`, 50, 62, { size: 32, title: true, maxWidth: 900 });
    drawProgressBar(ctx, { x: 50, y: 88, w: 900, h: 44, ratio: d.totalPct / 100, from: '#5865f2', to: '#57f287', glow: true });
    text(ctx, `${d.totalPct.toFixed(1)} %`, 500, 119, { size: 24, bold: true, align: 'center' });
    text(ctx, `${d.totalDone} / ${d.total} quêtes terminées`, 50, 164, { size: 20, color: PALETTE.muted });

    for (let i = 0; i < d.rows.length; i++) {
        const r = d.rows[i];
        const y = 182 + i * 96;
        panel(ctx, 40, y, 920, 84, { r: 20 });
        ctx.fillStyle = r.color;
        ctx.fillRect(40, y + 14, 6, 56);
        const icon = await drawIcon(ctx, `rarity-${r.rarity}`, 78, y + 28, 34);
        if (!icon) { ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(78, y + 28, 9, 0, Math.PI * 2); ctx.fill(); }
        text(ctx, `${r.label}`, 104, y + 34, { size: 20, bold: true, color: r.color });
        text(ctx, `${r.done}/${r.total} · ${((r.done / r.total) * 100).toFixed(0)} %`, 940, y + 34, { size: 17, color: PALETTE.muted, align: 'right' });
        if (r.title) {
            text(ctx, r.title, 104, y + 56, { size: 17, maxWidth: 560 });
            drawProgressBar(ctx, { x: 104, y: y + 62, w: 560, h: 14, ratio: r.progress / r.goal, from: r.color, to: '#ffffff', glow: true });
            text(ctx, r.progressText, 690, y + 74, { size: 17, bold: true });
            text(ctx, r.rewardText, 940, y + 74, { size: 17, bold: true, color: PALETTE.gold, align: 'right' });
        } else {
            text(ctx, 'Toutes les quêtes de cette rareté sont terminées', 104, y + 62, { size: 18, color: PALETTE.ok });
        }
    }
    return canvas.toBuffer('image/png');
}