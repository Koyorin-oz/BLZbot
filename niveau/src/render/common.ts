// DESTINATION: niveau/src/render/common.ts
import path from 'node:path';
import fs from 'node:fs';
import { CanvasRenderingContext2D, registerFont } from 'canvas';

const ASSETS = path.join(__dirname, '..', 'assets');
export const assetPath = (...p: string[]): string => path.join(ASSETS, ...p);

let fontsReady = false;
export function ensureFonts(): void {
    if (fontsReady) return;
    fontsReady = true;
    try {
        registerFont(assetPath('fonts', 'Poppins-Regular.ttf'), { family: 'Poppins' });
        registerFont(assetPath('fonts', 'Poppins-Bold.ttf'), { family: 'Poppins', weight: 'bold' });
    } catch { /* police absente : le système prend le relais */ }
}
export const FONT = (size: number, bold = false): string => `${bold ? 'bold ' : ''}${size}px Poppins, sans-serif`;
export const hasAsset = (...p: string[]): boolean => fs.existsSync(assetPath(...p));

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

export function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
    return `${t}…`;
}

export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
}

/** Emblème de rang dessiné (pas d'asset requis). Pose `assets/ranks/<key>.png` pour le remplacer. */
export function drawRankEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string, label: string): void {
    const w = size, h = size * 1.15;
    const grad = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, '#00000066');
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = size * 0.25;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h / 2);
    ctx.lineTo(cx + w / 2, cy - h / 4);
    ctx.lineTo(cx + w / 2, cy + h / 8);
    ctx.quadraticCurveTo(cx + w / 2, cy + h / 2.6, cx, cy + h / 2);
    ctx.quadraticCurveTo(cx - w / 2, cy + h / 2.6, cx - w / 2, cy + h / 8);
    ctx.lineTo(cx - w / 2, cy - h / 4);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = size * 0.04;
    ctx.strokeStyle = '#ffffffcc';
    ctx.stroke();
    ctx.fillStyle = '#10131ccc';
    ctx.font = FONT(size * 0.5, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + size * 0.02);
    ctx.restore();
}
