import { CanvasRenderingContext2D, createCanvas } from 'canvas';
import type { PersonalStats } from '../services/stats';
import { ensureFonts, fitText, FONT } from './common';
import { PALETTE, drawAvatar, drawBackground, fetchAvatar, panel, text } from './theme';

const WIDTH = 1000;
const HEIGHT = 620;

export interface ProfileStatsCardInput {
    displayName: string;
    avatarUrl: string | null;
    periodLabel: string;
    stats: PersonalStats;
}

function compact(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
    return Math.floor(value).toLocaleString('fr-FR');
}

function duration(milliseconds: number): string {
    const minutes = Math.floor(milliseconds / 60_000);
    const days = Math.floor(minutes / 1_440);
    const hours = Math.floor((minutes % 1_440) / 60);
    const remainder = minutes % 60;
    if (days) return `${days} j ${hours} h`;
    if (hours) return `${hours} h ${remainder} min`;
    return `${remainder} min`;
}

function trend(stats: PersonalStats): { direction: 'up' | 'down' | 'same' | 'none'; label: string } {
    if (stats.previousMessages === null) return { direction: 'none', label: 'Pas de période précédente' };
    const delta = stats.messages - stats.previousMessages;
    if (delta === 0) return { direction: 'same', label: 'Aucune variation' };
    if (stats.previousMessages === 0) {
        return { direction: 'up', label: `+${compact(stats.messages)} nouveau${stats.messages === 1 ? '' : 'x'} message${stats.messages === 1 ? '' : 's'}` };
    }

    const percentage = Math.abs(delta) / stats.previousMessages * 100;
    const sign = delta > 0 ? '+' : '−';
    return {
        direction: delta > 0 ? 'up' : 'down',
        label: `${sign}${compact(Math.abs(delta))} messages · ${sign}${percentage.toFixed(1)} %`,
    };
}

function drawTrendArrow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    direction: 'up' | 'down' | 'same',
    color: string,
): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (direction === 'up') {
        ctx.moveTo(x, y + 15);
        ctx.lineTo(x, y - 15);
        ctx.moveTo(x, y - 15);
        ctx.lineTo(x - 9, y - 6);
        ctx.moveTo(x, y - 15);
        ctx.lineTo(x + 9, y - 6);
    } else if (direction === 'down') {
        ctx.moveTo(x, y - 15);
        ctx.lineTo(x, y + 15);
        ctx.moveTo(x, y + 15);
        ctx.lineTo(x - 9, y + 6);
        ctx.moveTo(x, y + 15);
        ctx.lineTo(x + 9, y + 6);
    } else {
        ctx.moveTo(x - 13, y);
        ctx.lineTo(x + 13, y);
        ctx.moveTo(x + 13, y);
        ctx.lineTo(x + 5, y - 8);
        ctx.moveTo(x + 13, y);
        ctx.lineTo(x + 5, y + 8);
    }
    ctx.stroke();
    ctx.restore();
}

function drawChannelBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    title: string,
    rows: PersonalStats['textChannels'],
    voice: boolean,
): void {
    const y = 356;
    const width = 440;
    panel(ctx, x, y, width, 224, { r: 20, fill: '#ffffff12', stroke: '#ffffff20' });
    text(ctx, title, x + 24, y + 40, { size: 19, bold: true, color: PALETTE.muted });
    if (!rows.length) {
        text(ctx, 'Aucune activité sur cette période.', x + 24, y + 112, { size: 18, color: PALETTE.dim });
        return;
    }

    rows.forEach((channel, index) => {
        const rowY = y + 82 + index * 45;
        text(ctx, `${index + 1}.`, x + 25, rowY, { size: 18, bold: true, color: PALETTE.muted });
        text(ctx, fitText(ctx, channel.channelName, 235), x + 59, rowY, { size: 19, bold: true, maxWidth: 235 });
        text(ctx, voice ? duration(channel.count) : compact(channel.count), x + width - 24, rowY, {
            size: 17, bold: true, color: '#ffffff', align: 'right',
        });
    });
}

export async function renderPersonalStats(input: ProfileStatsCardInput): Promise<Buffer> {
    ensureFonts();
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, WIDTH, HEIGHT, 'bg-profile', ['#54151a', '#260b12'], 0.45);

    text(ctx, 'STATISTIQUES UTILISATEUR', 46, 48, { size: 31, title: true });
    const avatar = await fetchAvatar(input.avatarUrl);
    drawAvatar(ctx, avatar, 77, 111, 34, '#ffffff66');
    text(ctx, fitText(ctx, input.displayName, 690), 132, 108, { size: 27, bold: true, maxWidth: 690 });
    text(ctx, input.periodLabel, 132, 137, { size: 17, color: PALETTE.muted });

    panel(ctx, 40, 170, 920, 160, { r: 20, fill: '#ffffff12', stroke: '#ffffff20' });
    text(ctx, 'MESSAGES SUR LA PÉRIODE', 66, 209, { size: 17, bold: true, color: PALETTE.muted });
    text(ctx, compact(input.stats.messages), 66, 290, { size: 54, title: true });

    const change = trend(input.stats);
    const color = change.direction === 'up' ? '#57f287'
        : change.direction === 'down' ? '#ed6a70'
            : PALETTE.muted;
    if (change.direction !== 'none') drawTrendArrow(ctx, 420, 257, change.direction, color);
    text(ctx, change.label, 450, 253, { size: 19, bold: true, color, maxWidth: 185 });
    text(ctx, 'par rapport à la période précédente', 450, 280, { size: 13, color: PALETTE.muted, maxWidth: 190 });

    ctx.strokeStyle = '#ffffff22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(668, 190);
    ctx.lineTo(668, 310);
    ctx.stroke();
    text(ctx, 'TEMPS VOCAL', 700, 209, { size: 17, bold: true, color: PALETTE.muted });
    text(ctx, duration(input.stats.voiceMs), 700, 276, { size: 31, title: true, maxWidth: 230 });
    text(ctx, 'sur la période sélectionnée', 700, 304, { size: 14, color: PALETTE.muted });

    drawChannelBox(ctx, 40, 'TOP 3 · SALONS TEXTUELS', input.stats.textChannels, false);
    drawChannelBox(ctx, 520, 'TOP 3 · SALONS VOCAUX', input.stats.voiceChannels, true);

    return canvas.toBuffer('image/png');
}
