// DESTINATION: niveau/src/render/calendar.ts
import { createCanvas } from 'canvas';
import { CALENDAR, describeReward } from '../services/noel/config';
import { FONT, ensureFonts, fitText, roundRect, wrapLines } from './common';

/** Calendrier de l'Avent : jours ouverts ✔, jour courant en surbrillance, jours futurs verrouillés. */
export function renderCalendar(today: number, opened: number[]): Buffer {
    ensureFonts();
    const cols = 6, rows = 4, cw = 150, ch = 140, pad = 14, header = 90;
    const W = cols * cw + (cols + 1) * pad, H = header + rows * ch + (rows + 1) * pad;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0f2a1d');
    bg.addColorStop(1, '#14182b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = FONT(34, true);
    ctx.textAlign = 'left';
    ctx.fillText('Calendrier de l’Avent', pad + 8, 58);

    for (let d = 1; d <= 24; d++) {
        const i = d - 1;
        const x = pad + (i % cols) * (cw + pad), y = header + pad + Math.floor(i / cols) * (ch + pad);
        const isOpen = opened.includes(d), isToday = d === today, future = d > today;
        ctx.fillStyle = isOpen ? '#1f5c3a' : isToday ? '#7a1f2b' : future ? '#1b1f33' : '#2a2d44';
        roundRect(ctx, x, y, cw, ch, 16);
        ctx.fill();
        if (isToday) { ctx.lineWidth = 3; ctx.strokeStyle = '#ffd166'; ctx.stroke(); }
        ctx.textAlign = 'left';
        ctx.fillStyle = future ? '#5a6088' : '#ffffff';
        ctx.font = FONT(28, true);
        ctx.fillText(String(d), x + 14, y + 38);
        ctx.textAlign = 'center';
        ctx.font = FONT(14);
        if (future) { ctx.fillStyle = '#5a6088'; ctx.fillText('verrouillé', x + cw / 2, y + 90); continue; }
        const text = describeReward(CALENDAR[i]).replace(/[^\p{L}\p{N}\s%+X]/gu, '').trim();
        ctx.fillStyle = isOpen ? '#bff5d2' : '#ffe9a8';
        const lines = wrapLines(ctx, text, cw - 20).slice(0, 3);
        lines.forEach((l, k) => ctx.fillText(fitText(ctx, l, cw - 16), x + cw / 2, y + 72 + k * 18));
        if (isOpen) { ctx.fillStyle = '#7CFFB2'; ctx.font = FONT(22, true); ctx.fillText('✔', x + cw - 20, y + 30); }
    }
    return canvas.toBuffer('image/png');
}
