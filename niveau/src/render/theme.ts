// DESTINATION: niveau/src/render/theme.ts
/** Briques communes à tous les canvas : fonds, barres de progression, étoiles, avatars, icônes. */
import { CanvasRenderingContext2D, Image, loadImage } from 'canvas';
import { loadAsset } from './assets';
import { FONT, TITLE, roundRect } from './common';

export const PALETTE = {
    ink: '#f4f6ff', muted: '#aab1d6', dim: '#6f77a3', panel: '#ffffff12', panelStrong: '#ffffff1f',
    gold: '#ffd166', ok: '#57f287', bad: '#ed4245', noelRed: '#c0392b', noelGreen: '#1e6b46', blurple: '#5865f2',
} as const;

export type Gradient2 = readonly [string, string];

/** Fond : image `slug` recadrée en « cover » (+ voile sombre), sinon dégradé. */
export async function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, slug: string, fallback: Gradient2, veil = 0.35): Promise<void> {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, fallback[0]);
    grad.addColorStop(1, fallback[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const img = await loadAsset(slug);
    if (!img) return;
    const r = Math.max(w / img.width, h / img.height);
    const dw = img.width * r, dh = img.height * r;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    if (veil > 0) { ctx.fillStyle = `rgba(8,10,20,${veil})`; ctx.fillRect(0, 0, w, h); }
}

/** Calque transparent (neige…) étiré sur tout le canvas. */
export async function drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, slug: string): Promise<void> {
    const img = await loadAsset(slug);
    if (img) ctx.drawImage(img, 0, 0, w, h);
}

/** Dessine l'icône `slug` (contain, centrée dans size×size) ; sinon appelle `fallback`. */
export async function drawIcon(ctx: CanvasRenderingContext2D, slug: string, cx: number, cy: number, size: number, fallback?: () => void): Promise<boolean> {
    const img = await loadAsset(slug);
    if (!img) { fallback?.(); return false; }
    const r = Math.min(size / img.width, size / img.height);
    ctx.drawImage(img, cx - (img.width * r) / 2, cy - (img.height * r) / 2, img.width * r, img.height * r);
    return true;
}

export function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r : r * 0.45;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
}

export type StarState = 'yellow' | 'red' | 'lost' | 'empty';

/** Étoile (image `icon-star-yellow` / `icon-star-red` si fournie, sinon étoile vectorielle). */
export async function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, state: StarState): Promise<void> {
    const slug = state === 'red' ? 'icon-star-red' : 'icon-star-yellow';
    if (state === 'yellow' || state === 'red') {
        const ok = await drawIcon(ctx, slug, cx, cy, r * 2.2);
        if (ok) return;
    }
    ctx.save();
    starPath(ctx, cx, cy, r);
    if (state === 'yellow' || state === 'red') {
        const g = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
        g.addColorStop(0, state === 'red' ? '#ff8a80' : '#fff3b0');
        g.addColorStop(1, state === 'red' ? '#d32f2f' : '#f5b301');
        ctx.fillStyle = g;
        ctx.shadowColor = state === 'red' ? '#ff5252' : '#ffd54f';
        ctx.shadowBlur = r * 0.8;
        ctx.fill();
    } else if (state === 'lost') {
        ctx.fillStyle = '#ffffff14';
        ctx.fill();
        ctx.strokeStyle = '#ed4245aa';
        ctx.lineWidth = Math.max(2, r * 0.12);
        ctx.stroke();
    } else {
        ctx.strokeStyle = '#ffffff40';
        ctx.lineWidth = Math.max(2, r * 0.1);
        ctx.stroke();
    }
    ctx.restore();
}

export interface BarOptions {
    x: number; y: number; w: number; h: number;
    ratio: number;
    from: string; to: string;
    /** Repères verticaux (0-1), ex. [0.25, 0.5, 0.75]. */
    ticks?: number[];
    /** Repère de seuil (ex. quêtes « moins de N »). */
    threshold?: { ratio: number; color: string };
    glow?: boolean;
}

/** Vraie barre de progression : piste, remplissage dégradé, reflet, graduations, halo. */
export function drawProgressBar(ctx: CanvasRenderingContext2D, o: BarOptions): void {
    const r = Math.min(o.h / 2, 28);
    const ratio = Math.max(0, Math.min(1, o.ratio));
    ctx.save();
    ctx.fillStyle = '#00000066';
    roundRect(ctx, o.x, o.y, o.w, o.h, r);
    ctx.fill();
    ctx.strokeStyle = '#ffffff22';
    ctx.lineWidth = 2;
    roundRect(ctx, o.x, o.y, o.w, o.h, r);
    ctx.stroke();

    if (ratio > 0) {
        const fw = Math.max(o.h, o.w * ratio);
        ctx.save();
        roundRect(ctx, o.x, o.y, o.w, o.h, r);
        ctx.clip();
        const g = ctx.createLinearGradient(o.x, 0, o.x + o.w, 0);
        g.addColorStop(0, o.from);
        g.addColorStop(1, o.to);
        if (o.glow) { ctx.shadowColor = o.to; ctx.shadowBlur = o.h * 0.6; }
        ctx.fillStyle = g;
        roundRect(ctx, o.x, o.y, fw, o.h, r);
        ctx.fill();
        ctx.shadowBlur = 0;
        const shine = ctx.createLinearGradient(0, o.y, 0, o.y + o.h);
        shine.addColorStop(0, '#ffffff55');
        shine.addColorStop(0.5, '#ffffff10');
        shine.addColorStop(1, '#00000033');
        ctx.fillStyle = shine;
        roundRect(ctx, o.x, o.y, fw, o.h, r);
        ctx.fill();
        ctx.restore();
    }
    for (const t of o.ticks ?? []) {
        const tx = o.x + o.w * t;
        ctx.strokeStyle = '#ffffff44';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, o.y + o.h * 0.18);
        ctx.lineTo(tx, o.y + o.h * 0.82);
        ctx.stroke();
    }
    if (o.threshold) {
        const tx = o.x + o.w * Math.max(0, Math.min(1, o.threshold.ratio));
        ctx.strokeStyle = o.threshold.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(tx, o.y - 6);
        ctx.lineTo(tx, o.y + o.h + 6);
        ctx.stroke();
    }
    ctx.restore();
}

// ───────────── Avatars ─────────────
const avatarCache = new Map<string, { img: Image | null; at: number }>();
const AVATAR_TTL_MS = 10 * 60_000;

export async function fetchAvatar(url: string | null | undefined, timeoutMs = 2500): Promise<Image | null> {
    if (!url) return null;
    const hit = avatarCache.get(url);
    if (hit && Date.now() - hit.at < AVATAR_TTL_MS) return hit.img;
    let img: Image | null = null;
    try {
        img = await Promise.race([loadImage(url), new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))]);
    } catch { img = null; }
    avatarCache.set(url, { img, at: Date.now() });
    if (avatarCache.size > 300) avatarCache.delete(avatarCache.keys().next().value as string);
    return img;
}

export function drawAvatar(ctx: CanvasRenderingContext2D, img: Image | null, cx: number, cy: number, r: number, ring: string): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (img) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    else { ctx.fillStyle = '#2b2f4a'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
    ctx.restore();
    ctx.lineWidth = Math.max(3, r * 0.07);
    ctx.strokeStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
    ctx.stroke();
}

// ───────────── Texte ─────────────
export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, o: { size: number; color?: string; bold?: boolean; align?: CanvasTextAlign; title?: boolean; maxWidth?: number }): void {
    ctx.font = o.title ? TITLE(o.size) : FONT(o.size, o.bold);
    ctx.fillStyle = o.color ?? PALETTE.ink;
    ctx.textAlign = o.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(o.maxWidth ? fitInto(ctx, value, o.maxWidth) : value, x, y);
}

function fitInto(ctx: CanvasRenderingContext2D, value: string, max: number): string {
    if (ctx.measureText(value).width <= max) return value;
    let t = value;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t}…`;
}

export function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, o: { r?: number; fill?: string; stroke?: string } = {}): void {
    ctx.save();
    ctx.fillStyle = o.fill ?? PALETTE.panel;
    roundRect(ctx, x, y, w, h, o.r ?? 20);
    ctx.fill();
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.restore();
}

export function chip(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, color: string): number {
    ctx.font = FONT(20, true);
    const w = ctx.measureText(label).width + 34;
    ctx.fillStyle = `${color}33`;
    roundRect(ctx, x, y, w, 38, 19);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 17, y + 20);
    ctx.textBaseline = 'alphabetic';
    return w;
}