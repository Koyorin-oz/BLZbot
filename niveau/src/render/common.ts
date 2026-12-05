// DESTINATION: niveau/src/render/common.ts
import path from 'node:path';
import fs from 'node:fs';
import { CanvasRenderingContext2D, registerFont } from 'canvas';
import { assetFile, loadAsset, rankSlug } from './assets';

const ASSETS = path.join(__dirname, '..', 'assets');
export const assetPath = (...p: string[]): string => path.join(ASSETS, ...p);

let fontsReady = false;
export function ensureFonts(): void {
    if (fontsReady) return;
    fontsReady = true;
    const reg = (file: string | null, family: string, weight?: string): void => {
        if (!file) return;
        try { registerFont(file, weight ? { family, weight } : { family }); } catch { /* police illisible : on retombe sur Poppins */ }
    };
    reg(assetPath('fonts', 'Poppins-Regular.ttf'), 'Poppins');
    reg(assetPath('fonts', 'Poppins-Bold.ttf'), 'Poppins', 'bold');
    reg(assetFile('font-title'), 'BLZTitle');
    reg(assetFile('font-text'), 'BLZText');
    reg(assetFile('font-emoji'), 'BLZEmoji');
}
const STACK = 'BLZText, Poppins, BLZEmoji, sans-serif';
export const FONT = (size: number, bold = false): string => `${bold ? 'bold ' : ''}${size}px ${STACK}`;
/** Police de titre : « font-title » si fournie, sinon Poppins Bold. */
export const TITLE = (size: number): string => `bold ${size}px BLZTitle, Poppins, BLZEmoji, sans-serif`;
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
    let low = 0;
    let high = text.length;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
        else high = mid - 1;
    }
    return `${text.slice(0, low)}…`;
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

export interface EmblemRank { key: string; color: string; name: string }

/** Emblème de rang : image `rank-<slug>` si fournie, sinon écusson dessiné aux couleurs du rang. */
export async function drawRankEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, rank: EmblemRank): Promise<void> {
    const img = await loadAsset(rankSlug(rank.key));
    if (img) {
        const r = Math.min(size / img.width, size / img.height);
        ctx.drawImage(img, cx - (img.width * r) / 2, cy - (img.height * r) / 2, img.width * r, img.height * r);
        return;
    }
    const color = rank.color;
    const label = rank.name.slice(0, 1);
    const w = size, h = size * 1.15;
    const grad = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    const stone = rank.key === 'sans-rang';
    grad.addColorStop(0, stone ? '#777777' : '#ffffff');
    grad.addColorStop(0.35, color);
    grad.addColorStop(1, stone ? '#111111' : '#00000066');
    ctx.save();
    ctx.shadowColor = stone ? '#111111' : color;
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
    ctx.strokeStyle = stone ? '#a0a0a088' : '#ffffffcc';
    ctx.stroke();
    if (stone) {
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.19, cy - size * 0.12);
        ctx.lineTo(cx - size * 0.04, cy + size * 0.02);
        ctx.lineTo(cx - size * 0.12, cy + size * 0.23);
        ctx.moveTo(cx + size * 0.19, cy - size * 0.04);
        ctx.lineTo(cx + size * 0.05, cy + size * 0.1);
        ctx.lineTo(cx + size * 0.15, cy + size * 0.24);
        ctx.strokeStyle = '#d0d0d044';
        ctx.lineWidth = size * 0.018;
        ctx.stroke();
    }
    ctx.fillStyle = '#10131ccc';
    ctx.font = TITLE(size * 0.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + size * 0.02);
    ctx.restore();
}