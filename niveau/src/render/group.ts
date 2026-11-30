// DESTINATION: niveau/src/render/group.ts
import { createCanvas, Image } from 'canvas';
import { ensureFonts } from './common';
import { PALETTE, drawAvatar, drawBackground, drawIcon, drawProgressBar, fetchAvatar, panel, text } from './theme';

export interface GroupMemberInput { name: string; tp: number; owner: boolean; avatarUrl?: string | null }
export interface GroupCanvasInput {
    name: string;
    level: number;
    maxLevel: number;
    into: number;
    next: number | null;
    totalTp: number;
    bonusPct: number;
    members: GroupMemberInput[];
}

const fmt = (n: number): string => Math.floor(n).toLocaleString('fr-FR');

export async function renderGroup(d: GroupCanvasInput): Promise<Buffer> {
    ensureFonts();
    const W = 1000, H = 280 + Math.max(1, d.members.length) * 74;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);

    await drawIcon(ctx, 'icon-group', 84, 72, 64);
    text(ctx, d.name, 140, 70, { size: 44, title: true, maxWidth: 560 });
    text(ctx, `Niveau ${d.level} / ${d.maxLevel}`, 140, 106, { size: 22, color: '#7fe5d9', bold: true });
    panel(ctx, 730, 40, 220, 84, { r: 22, fill: '#3ba7a033', stroke: '#3ba7a0' });
    text(ctx, `+${d.bonusPct} %`, 840, 84, { size: 38, title: true, align: 'center', color: '#7fe5d9' });
    text(ctx, 'XP et starss', 840, 110, { size: 16, color: PALETTE.muted, align: 'center' });

    const ratio = d.next ? d.into / d.next : 1;
    drawProgressBar(ctx, { x: 50, y: 148, w: 900, h: 44, ratio, from: '#1f8a83', to: '#7fe5d9', glow: true });
    text(ctx, d.next ? `${fmt(d.into)} / ${fmt(d.next)} TP` : 'Niveau maximum !', 500, 179, { size: 22, bold: true, align: 'center' });
    text(ctx, `Total du groupe : ${fmt(d.totalTp)} TP`, 50, 228, { size: 20, color: PALETTE.muted });
    text(ctx, `${d.members.length}/4 membres`, 950, 228, { size: 20, color: PALETTE.muted, align: 'right' });

    const avatars: Array<Image | null> = await Promise.all(d.members.map((m) => fetchAvatar(m.avatarUrl)));
    const maxTp = Math.max(1, ...d.members.map((m) => m.tp));
    for (let i = 0; i < d.members.length; i++) {
        const m = d.members[i];
        const y = 246 + i * 74;
        panel(ctx, 40, y, 920, 64, { r: 18 });
        drawAvatar(ctx, avatars[i], 92, y + 32, 24, m.owner ? '#ffd166' : '#ffffff44');
        text(ctx, `${m.owner ? '👑 ' : ''}${m.name}`, 134, y + 30, { size: 22, bold: true, maxWidth: 330 });
        text(ctx, m.owner ? 'Créateur' : 'Membre', 134, y + 52, { size: 15, color: PALETTE.muted });
        drawProgressBar(ctx, { x: 500, y: y + 24, w: 270, h: 16, ratio: m.tp / maxTp, from: '#1f8a83', to: '#7fe5d9' });
        text(ctx, `${fmt(m.tp)} TP`, 940, y + 40, { size: 22, bold: true, align: 'right' });
    }
    return canvas.toBuffer('image/png');
}