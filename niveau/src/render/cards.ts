import { CanvasRenderingContext2D, createCanvas, Image, loadImage } from 'canvas';
import type { CardRarity } from '../services/cards/catalog';
import type { OwnedCard } from '../services/cards/service';
import { assetPath, FONT, ensureFonts, roundRect } from './common';

const CARD_WIDTH = 180;
const CARD_HEIGHT = 250; // ratio ~0.72 comme une vraie carte Pokémon
const CARD_SCALE = 1.4;
const GAP = 14;
const MARGIN_X = 32;
const MARGIN_Y = 32;
const COLUMNS = 4;
const ROWS = 2;
const DISPLAY_CARD_WIDTH = CARD_WIDTH * CARD_SCALE;
const DISPLAY_CARD_HEIGHT = CARD_HEIGHT * CARD_SCALE;
export const CARD_COLLECTION_PAGE_SIZE = COLUMNS * ROWS;
const WIDTH = MARGIN_X * 2 + COLUMNS * DISPLAY_CARD_WIDTH + (COLUMNS - 1) * GAP;
const HEIGHT = MARGIN_Y * 2 + ROWS * DISPLAY_CARD_HEIGHT + (ROWS - 1) * GAP;
const INK = '#4a3526';
const TEXT = '#3b2c20';
const CHRISTMAS_TREE_EMOJI = '🎄';

function emojiSize(ctx: CanvasRenderingContext2D): number {
    const fontSize = Number.parseFloat(ctx.font.match(/[\d.]+px/)?.[0] ?? '10px');
    return fontSize * 1.2;
}

function measureCardText(ctx: CanvasRenderingContext2D, text: string): number {
    const parts = text.split(/🎄\uFE0F?/u);
    const size = emojiSize(ctx);
    const fontSize = size / 1.2;
    return parts.reduce((width, part) => width + ctx.measureText(part).width, 0)
        + (parts.length - 1) * (size + fontSize * 0.08);
}

function fitCardText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (measureCardText(ctx, text) <= maxWidth) return text;
    const characters = Array.from(text);
    let low = 0;
    let high = characters.length;
    while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (measureCardText(ctx, `${characters.slice(0, mid).join('')}…`) <= maxWidth) low = mid;
        else high = mid - 1;
    }
    return `${characters.slice(0, low).join('')}…`;
}

function wrapCardText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(' ')) {
        const candidate = line ? `${line} ${word}` : word;
        if (measureCardText(ctx, candidate) > maxWidth && line) {
            lines.push(line);
            line = word;
        } else {
            line = candidate;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function drawTextWithEmojis(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, christmasTree: Image): void {
    const parts = text.split(/🎄\uFE0F?/u);
    if (parts.length === 1) {
        ctx.fillText(text, x, y);
        return;
    }

    const size = emojiSize(ctx);
    const gap = size / 1.2 * 0.08;
    const textWidth = measureCardText(ctx, text);
    const alignment = ctx.textAlign;
    let cursor = alignment === 'center' ? x - textWidth / 2 : alignment === 'right' ? x - textWidth : x;

    ctx.textAlign = 'left';
    parts.forEach((part, index) => {
        if (part) {
            ctx.fillText(part, cursor, y);
            cursor += ctx.measureText(part).width;
        }
        if (index < parts.length - 1) {
            ctx.drawImage(christmasTree, cursor, y - size / 2, size, size);
            cursor += size + gap;
        }
    });
    ctx.textAlign = alignment;
}

/* ------------------------------------------------------------------ */
/*  Styles par rareté                                                  */
/* ------------------------------------------------------------------ */

interface CardStyle {
    label: string;
    frame: [string, string, string]; // cadre métallique
    bodyTop: string;
    bodyBottom: string;
    skyTop: string;
    skyBottom: string;
    hill: string;
    hillDark: string;
    sun: string;
    main: string; // couleur principale des icônes
    accent: string;
    holo: boolean;
}

const RARITY_STYLE: Record<CardRarity, CardStyle> = {
    commune: {
        label: 'COMMUNE', frame: ['#eef0f2', '#a4a9af', '#d9dcdf'],
        bodyTop: '#dff2c8', bodyBottom: '#86c264', skyTop: '#f0fadf', skyBottom: '#c4e6a6',
        hill: '#7bbf68', hillDark: '#5fa457', sun: '#fff19a', main: '#4f9a3f', accent: '#3f7a35', holo: false,
    },
    rare: {
        label: 'RARE', frame: ['#eaf2f8', '#9db4c6', '#d3e1ec'],
        bodyTop: '#d9eefc', bodyBottom: '#68ade2', skyTop: '#e8f6ff', skyBottom: '#b4defa',
        hill: '#7ec6b0', hillDark: '#5aae98', sun: '#fff1a0', main: '#2f86c4', accent: '#2a6a9c', holo: false,
    },
    epique: {
        label: 'ÉPIQUE', frame: ['#f1ecf8', '#aaa0bd', '#ddd6ea'],
        bodyTop: '#eadffa', bodyBottom: '#9d78d2', skyTop: '#f5edff', skyBottom: '#d3bdf2',
        hill: '#93c9a4', hillDark: '#76b08a', sun: '#fff0a0', main: '#7d55c0', accent: '#5f3f9a', holo: true,
    },
    legendaire: {
        label: 'LÉGENDAIRE', frame: ['#fff3c4', '#d7a93a', '#f5dc8b'],
        bodyTop: '#fff2b0', bodyBottom: '#f3b92c', skyTop: '#fff9d6', skyBottom: '#ffe28a',
        hill: '#9ccf6a', hillDark: '#7fb85a', sun: '#fff37c', main: '#e69a1c', accent: '#b9741a', holo: true,
    },
    mythique: {
        label: 'MYTHIQUE', frame: ['#ffe6ee', '#d49bb0', '#f6cdda'],
        bodyTop: '#ffdff0', bodyBottom: '#e676b6', skyTop: '#ffeef8', skyBottom: '#f8bfe0',
        hill: '#9fd08e', hillDark: '#82b873', sun: '#ffe89b', main: '#d2549c', accent: '#a23d78', holo: true,
    },
    speciale: {
        label: 'SPÉCIALE', frame: ['#ffe9d0', '#c98652', '#f1c398'],
        bodyTop: '#ffdcc0', bodyBottom: '#ec6a45', skyTop: '#fff2e0', skyBottom: '#ffc9a0',
        hill: '#8fc86f', hillDark: '#74b055', sun: '#fff18b', main: '#d8552f', accent: '#a9402a', holo: true,
    },
};

const LOCKED_STYLE: CardStyle = {
    label: '???', frame: ['#e4e4e4', '#9a9a9a', '#d0d0d0'],
    bodyTop: '#dedede', bodyBottom: '#a9a9a9', skyTop: '#e8e5de', skyBottom: '#c9c5bc',
    hill: '#aaa69e', hillDark: '#8f8b83', sun: '#c6c1b6', main: '#8a8680', accent: '#77736d', holo: false,
};

const RARITY_ICON: Record<CardRarity, string> = {
    commune: 'rarity-commune',
    rare: 'rarity-rare',
    epique: 'rarity-epique',
    legendaire: 'rarity-legendaire',
    mythique: 'rarity-mythique',
    speciale: 'rarity-star',
};

/* ------------------------------------------------------------------ */
/*  Helpers de dessin                                                  */
/* ------------------------------------------------------------------ */

type Pt = [number, number];
interface Pal { main: string; light: string }
type IconFn = (ctx: CanvasRenderingContext2D, p: Pal) => void;

function mix(a: string, b: string, t: number): string {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function fillStroke(ctx: CanvasRenderingContext2D, fill: string): void {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
}

function poly(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
}

function regularPoly(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, rot = -Math.PI / 2): void {
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const a = rot + (i * Math.PI * 2) / n;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    poly(ctx, pts);
}

function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points = 5): void {
    const pts: Pt[] = [];
    for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = -Math.PI / 2 + (i * Math.PI) / points;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    poly(ctx, pts);
}

function sparklePath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x + s * 0.18, y - s * 0.18, x + s, y);
    ctx.quadraticCurveTo(x + s * 0.18, y + s * 0.18, x, y + s);
    ctx.quadraticCurveTo(x - s * 0.18, y + s * 0.18, x - s, y);
    ctx.quadraticCurveTo(x - s * 0.18, y - s * 0.18, x, y - s);
    ctx.closePath();
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
    sparklePath(ctx, x, y, size);
    ctx.fillStyle = color;
    ctx.fill();
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.beginPath();
    ctx.moveTo(x, y + 15 * scale);
    ctx.bezierCurveTo(x - 2 * scale, y + 8 * scale, x + 3 * scale, y + 4 * scale, x + 9 * scale, y + 6 * scale);
    ctx.bezierCurveTo(x + 11 * scale, y - 2 * scale, x + 23 * scale, y - 3 * scale, x + 26 * scale, y + 6 * scale);
    ctx.bezierCurveTo(x + 35 * scale, y + 3 * scale, x + 40 * scale, y + 9 * scale, x + 38 * scale, y + 15 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
}

function metalGradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: [string, string, string]): CanvasGradient {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, c[0]);
    g.addColorStop(0.3, c[1]);
    g.addColorStop(0.55, c[2]);
    g.addColorStop(0.8, c[1]);
    g.addColorStop(1, c[0]);
    return g;
}

/* ------------------------------------------------------------------ */
/*  Icônes vectorielles (espace normalisé -1 … 1)                      */
/* ------------------------------------------------------------------ */

function gem(color: string): IconFn {
    return (ctx) => {
        poly(ctx, [[-0.55, -0.7], [0.55, -0.7], [0.95, -0.15], [0, 0.92], [-0.95, -0.15]]);
        fillStroke(ctx, color);
        poly(ctx, [[-0.55, -0.7], [0.55, -0.7], [0.95, -0.15], [-0.95, -0.15]]);
        fillStroke(ctx, mix(color, '#ffffff', 0.45));
        ctx.beginPath();
        ctx.moveTo(-0.2, -0.7); ctx.lineTo(-0.45, -0.15);
        ctx.moveTo(0.2, -0.7); ctx.lineTo(0.45, -0.15);
        ctx.moveTo(-0.45, -0.15); ctx.lineTo(0, 0.92);
        ctx.moveTo(0.45, -0.15); ctx.lineTo(0, 0.92);
        ctx.lineWidth = 0.06;
        ctx.stroke();
    };
}

function medal(color: string): IconFn {
    return (ctx) => {
        poly(ctx, [[-0.62, -0.95], [-0.15, -0.95], [0.15, 0.1], [-0.32, 0.1]]);
        fillStroke(ctx, '#d9534f');
        poly(ctx, [[0.62, -0.95], [0.15, -0.95], [-0.15, 0.1], [0.32, 0.1]]);
        fillStroke(ctx, '#4f86d9');
        ctx.beginPath();
        ctx.arc(0, 0.3, 0.62, 0, Math.PI * 2);
        fillStroke(ctx, color);
        ctx.beginPath();
        ctx.arc(0, 0.3, 0.43, 0, Math.PI * 2);
        ctx.lineWidth = 0.05;
        fillStroke(ctx, mix(color, '#ffffff', 0.4));
        ctx.lineWidth = 0.07;
        starPath(ctx, 0, 0.3, 0.27, 0.12);
        fillStroke(ctx, '#fffdf2');
    };
}

function crown(ctx: CanvasRenderingContext2D): void {
    poly(ctx, [[-0.9, 0.65], [-0.9, -0.5], [-0.45, -0.05], [0, -0.8], [0.45, -0.05], [0.9, -0.5], [0.9, 0.65]]);
    fillStroke(ctx, '#f5bd2f');
    roundRect(ctx, -0.9, 0.33, 1.8, 0.32, 0.06);
    fillStroke(ctx, '#d4961c');
    for (const [jx, jy, c] of [[-0.9, -0.55, '#e0405a'], [0, -0.86, '#4f86d9'], [0.9, -0.55, '#3fbf7f']] as [number, number, string][]) {
        ctx.beginPath();
        ctx.arc(jx, jy, 0.14, 0, Math.PI * 2);
        fillStroke(ctx, c);
    }
}

function trophy(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    ctx.arc(-0.55, -0.45, 0.28, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.lineWidth = 0.22;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 0.11;
    ctx.strokeStyle = '#f5bd2f';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0.55, -0.45, 0.28, -Math.PI / 2, Math.PI / 2);
    ctx.lineWidth = 0.22;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 0.11;
    ctx.strokeStyle = '#f5bd2f';
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.moveTo(-0.58, -0.85);
    ctx.lineTo(0.58, -0.85);
    ctx.lineTo(0.5, -0.2);
    ctx.bezierCurveTo(0.45, 0.25, 0.15, 0.35, 0, 0.35);
    ctx.bezierCurveTo(-0.15, 0.35, -0.45, 0.25, -0.5, -0.2);
    ctx.closePath();
    fillStroke(ctx, '#f5bd2f');
    roundRect(ctx, -0.1, 0.35, 0.2, 0.3, 0.03);
    fillStroke(ctx, '#d4961c');
    roundRect(ctx, -0.45, 0.65, 0.9, 0.25, 0.06);
    fillStroke(ctx, '#b77a17');
    starPath(ctx, 0, -0.38, 0.22, 0.1);
    fillStroke(ctx, '#fffdf2');
}

function flamePath(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    ctx.moveTo(0, -0.95);
    ctx.bezierCurveTo(0.2, -0.5, 0.85, -0.2, 0.7, 0.35);
    ctx.bezierCurveTo(0.6, 0.8, 0.25, 0.95, 0, 0.95);
    ctx.bezierCurveTo(-0.3, 0.95, -0.75, 0.7, -0.7, 0.2);
    ctx.bezierCurveTo(-0.65, -0.1, -0.4, -0.2, -0.35, -0.5);
    ctx.bezierCurveTo(-0.2, -0.4, -0.1, -0.6, 0, -0.95);
    ctx.closePath();
}

const ICONS: Record<string, IconFn> = {
    // Enveloppe
    messages: (ctx, p) => {
        roundRect(ctx, -0.95, -0.62, 1.9, 1.24, 0.14);
        fillStroke(ctx, '#fffaf0');
        ctx.beginPath();
        ctx.moveTo(-0.9, -0.58); ctx.lineTo(0, 0.15); ctx.lineTo(0.9, -0.58);
        ctx.closePath();
        fillStroke(ctx, p.main);
        ctx.beginPath();
        ctx.moveTo(-0.9, 0.55); ctx.lineTo(-0.3, -0.02);
        ctx.moveTo(0.9, 0.55); ctx.lineTo(0.3, -0.02);
        ctx.lineWidth = 0.07;
        ctx.stroke();
    },
    // Micro
    voiceMinutes: (ctx, p) => {
        ctx.lineWidth = 0.14;
        ctx.beginPath();
        ctx.arc(0, -0.05, 0.58, 0, Math.PI);
        ctx.moveTo(0, 0.53); ctx.lineTo(0, 0.85);
        ctx.moveTo(-0.38, 0.85); ctx.lineTo(0.38, 0.85);
        ctx.stroke();
        ctx.lineWidth = 0.1;
        roundRect(ctx, -0.3, -0.95, 0.6, 1.15, 0.3);
        fillStroke(ctx, p.main);
        ctx.beginPath();
        ctx.moveTo(-0.13, -0.55); ctx.lineTo(0.13, -0.55);
        ctx.moveTo(-0.13, -0.3); ctx.lineTo(0.13, -0.3);
        ctx.moveTo(-0.13, -0.05); ctx.lineTo(0.13, -0.05);
        ctx.strokeStyle = p.light;
        ctx.lineWidth = 0.06;
        ctx.stroke();
    },
    // Image (cadre + montagne + soleil)
    images: (ctx, p) => {
        roundRect(ctx, -0.95, -0.7, 1.9, 1.4, 0.14);
        fillStroke(ctx, '#e8f6ff');
        ctx.beginPath();
        ctx.arc(0.45, -0.3, 0.16, 0, Math.PI * 2);
        fillStroke(ctx, '#ffd95a');
        poly(ctx, [[-0.88, 0.62], [-0.3, -0.1], [0.05, 0.35], [0.38, -0.02], [0.88, 0.62]]);
        fillStroke(ctx, p.main);
    },
    // Lecteur GIF (play)
    gifs: (ctx, p) => {
        roundRect(ctx, -0.95, -0.7, 1.9, 1.4, 0.2);
        fillStroke(ctx, p.main);
        poly(ctx, [[-0.25, -0.42], [0.5, 0], [-0.25, 0.42]]);
        fillStroke(ctx, '#fffdf2');
    },
    // Étincelles XP
    xp: (ctx, p) => {
        sparklePath(ctx, -0.12, 0.08, 0.88);
        fillStroke(ctx, p.main);
        sparklePath(ctx, 0.62, -0.62, 0.34);
        fillStroke(ctx, p.light);
        sparklePath(ctx, 0.58, 0.68, 0.24);
        fillStroke(ctx, p.light);
    },
    // Étoile + éclat
    starss: (ctx, p) => {
        starPath(ctx, 0, 0.06, 0.96, 0.42);
        fillStroke(ctx, p.main);
        starPath(ctx, 0, 0.06, 0.5, 0.22);
        ctx.fillStyle = p.light;
        ctx.fill();
        sparklePath(ctx, 0.72, -0.72, 0.26);
        fillStroke(ctx, '#fffdf2');
    },
    // Smiley
    reactions: (ctx) => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.92, 0, Math.PI * 2);
        fillStroke(ctx, '#ffd95a');
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(-0.32, -0.2, 0.11, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.32, -0.2, 0.11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,110,110,0.45)';
        ctx.beginPath(); ctx.arc(-0.55, 0.12, 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0.55, 0.12, 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0.05, 0.48, 0.2, Math.PI - 0.2);
        ctx.lineWidth = 0.1;
        ctx.stroke();
    },
    // Manette
    minigame: (ctx, p) => {
        roundRect(ctx, -0.97, -0.5, 1.94, 1.05, 0.45);
        fillStroke(ctx, p.main);
        // croix directionnelle
        ctx.beginPath();
        ctx.rect(-0.66, -0.12, 0.4, 0.14);
        ctx.rect(-0.53, -0.25, 0.14, 0.4);
        ctx.fillStyle = '#fffdf2';
        ctx.fill();
        // boutons
        for (const [bx, by] of [[0.42, -0.12], [0.62, 0.06], [0.42, 0.24], [0.22, 0.06]] as Pt[]) {
            ctx.beginPath();
            ctx.arc(bx, by, 0.09, 0, Math.PI * 2);
            ctx.fillStyle = p.light;
            ctx.fill();
        }
    },
    // Flèche de réponse
    reply: (ctx, p) => {
        ctx.beginPath();
        ctx.moveTo(-0.15, -0.38);
        ctx.lineTo(0.2, -0.38);
        ctx.bezierCurveTo(0.9, -0.38, 0.9, 0.62, 0.2, 0.62);
        ctx.lineTo(-0.2, 0.62);
        ctx.lineCap = 'round';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.42;
        ctx.stroke();
        ctx.strokeStyle = p.main;
        ctx.lineWidth = 0.26;
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.1;
        poly(ctx, [[-0.95, -0.38], [-0.25, -0.88], [-0.25, 0.12]]);
        fillStroke(ctx, p.main);
    },
    // Flamme (série)
    'icon-streak': (ctx) => {
        flamePath(ctx);
        fillStroke(ctx, '#f0742a');
        ctx.save();
        ctx.translate(0, 0.3);
        ctx.scale(0.55, 0.55);
        flamePath(ctx);
        ctx.fillStyle = '#ffd95a';
        ctx.fill();
        ctx.restore();
    },

    // ---- Raretés ----
    'rarity-commune': (ctx) => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.78, 0, Math.PI * 2);
        fillStroke(ctx, '#6fb85a');
        ctx.beginPath();
        ctx.arc(-0.25, -0.25, 0.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fill();
    },
    'rarity-rare': (ctx) => {
        poly(ctx, [[0, -0.95], [0.72, 0], [0, 0.95], [-0.72, 0]]);
        fillStroke(ctx, '#4f9ed6');
        poly(ctx, [[0, -0.95], [0.72, 0], [0, 0], [-0.72, 0]]);
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.fill();
    },
    'rarity-epique': gem('#9a6fd6'),
    'rarity-legendaire': (ctx) => {
        starPath(ctx, 0, 0, 0.98, 0.58, 8);
        fillStroke(ctx, '#f5b52f');
        ctx.beginPath();
        ctx.arc(0, 0, 0.4, 0, Math.PI * 2);
        fillStroke(ctx, '#fff2b0');
    },
    'rarity-mythique': (ctx) => {
        sparklePath(ctx, -0.1, 0.05, 0.9);
        fillStroke(ctx, '#e270b4');
        sparklePath(ctx, 0.65, -0.65, 0.3);
        fillStroke(ctx, '#fff2fa');
        sparklePath(ctx, 0.6, 0.65, 0.22);
        fillStroke(ctx, '#fff2fa');
    },
    'rarity-star': (ctx) => {
        starPath(ctx, 0, 0.06, 0.98, 0.42);
        fillStroke(ctx, '#ffd24a');
        starPath(ctx, 0, 0.06, 0.5, 0.22);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fill();
    },

    // ---- Rangs ----
    'rank-bronze': medal('#cd7f32'),
    'rank-argent': medal('#bfc7d1'),
    'rank-or': medal('#f2b632'),
    'rank-platine': medal('#8fd3e0'),
    'rank-diamant': gem('#6fd0f5'),
    // Émeraude : taille octogonale
    'rank-emeraude': (ctx) => {
        poly(ctx, [[-0.45, -0.9], [0.45, -0.9], [0.9, -0.45], [0.9, 0.45], [0.45, 0.9], [-0.45, 0.9], [-0.9, 0.45], [-0.9, -0.45]]);
        fillStroke(ctx, '#3fbf7f');
        poly(ctx, [[-0.27, -0.54], [0.27, -0.54], [0.54, -0.27], [0.54, 0.27], [0.27, 0.54], [-0.27, 0.54], [-0.54, 0.27], [-0.54, -0.27]]);
        ctx.lineWidth = 0.06;
        fillStroke(ctx, mix('#3fbf7f', '#ffffff', 0.45));
        ctx.beginPath();
        ctx.moveTo(-0.45, -0.9); ctx.lineTo(-0.27, -0.54);
        ctx.moveTo(0.45, -0.9); ctx.lineTo(0.27, -0.54);
        ctx.moveTo(0.9, -0.45); ctx.lineTo(0.54, -0.27);
        ctx.moveTo(0.9, 0.45); ctx.lineTo(0.54, 0.27);
        ctx.moveTo(0.45, 0.9); ctx.lineTo(0.27, 0.54);
        ctx.moveTo(-0.45, 0.9); ctx.lineTo(-0.27, 0.54);
        ctx.moveTo(-0.9, 0.45); ctx.lineTo(-0.54, 0.27);
        ctx.moveTo(-0.9, -0.45); ctx.lineTo(-0.54, -0.27);
        ctx.stroke();
    },
    // Rubis : losange taillé
    'rank-rubis': (ctx) => {
        poly(ctx, [[0, -0.95], [0.75, 0], [0, 0.95], [-0.75, 0]]);
        fillStroke(ctx, '#e0405a');
        poly(ctx, [[0, -0.5], [0.4, 0], [0, 0.5], [-0.4, 0]]);
        ctx.lineWidth = 0.06;
        fillStroke(ctx, mix('#e0405a', '#ffffff', 0.45));
        ctx.beginPath();
        ctx.moveTo(0, -0.95); ctx.lineTo(0, -0.5);
        ctx.moveTo(0.75, 0); ctx.lineTo(0.4, 0);
        ctx.moveTo(0, 0.95); ctx.lineTo(0, 0.5);
        ctx.moveTo(-0.75, 0); ctx.lineTo(-0.4, 0);
        ctx.stroke();
    },
    // Améthyste : cristal
    'rank-amethyste': (ctx) => {
        poly(ctx, [[0, -0.95], [0.48, -0.45], [0.48, 0.45], [0, 0.95], [-0.48, 0.45], [-0.48, -0.45]]);
        fillStroke(ctx, '#a46bd6');
        poly(ctx, [[0, -0.95], [0.48, -0.45], [0.48, 0.45], [0, 0.95]]);
        ctx.fillStyle = mix('#a46bd6', '#ffffff', 0.4);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-0.48, -0.45); ctx.lineTo(0.48, -0.45);
        ctx.moveTo(0, -0.45); ctx.lineTo(0, 0.95);
        ctx.lineWidth = 0.06;
        ctx.stroke();
        poly(ctx, [[0, -0.95], [0.48, -0.45], [0.48, 0.45], [0, 0.95], [-0.48, 0.45], [-0.48, -0.45]]);
        ctx.lineWidth = 0.1;
        ctx.stroke();
    },
    // Titane : hexagone / écrou
    'rank-titane': (ctx) => {
        regularPoly(ctx, 0, 0, 0.95, 6);
        fillStroke(ctx, '#8e99a8');
        regularPoly(ctx, 0, 0, 0.55, 6);
        fillStroke(ctx, '#c9d1db');
        ctx.beginPath();
        ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
        fillStroke(ctx, '#6c7685');
    },
    'rank-legendaire': crown,
    // Mythique : anneau + éclat
    'rank-mythique': (ctx) => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.82, 0, Math.PI * 2);
        ctx.lineWidth = 0.3;
        ctx.stroke();
        ctx.strokeStyle = '#e060b0';
        ctx.lineWidth = 0.16;
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.08;
        sparklePath(ctx, 0, 0, 0.5);
        fillStroke(ctx, '#fff2fa');
    },
    // Master : tour
    'rank-master': (ctx) => {
        poly(ctx, [
            [-0.7, 0.88], [-0.7, 0.62], [-0.5, 0.5], [-0.5, -0.2], [-0.7, -0.35], [-0.7, -0.92],
            [-0.4, -0.92], [-0.4, -0.66], [-0.15, -0.66], [-0.15, -0.92], [0.15, -0.92], [0.15, -0.66],
            [0.4, -0.66], [0.4, -0.92], [0.7, -0.92], [0.7, -0.35], [0.5, -0.2], [0.5, 0.5], [0.7, 0.62], [0.7, 0.88],
        ]);
        fillStroke(ctx, '#7a5cd6');
        roundRect(ctx, -0.16, 0.2, 0.32, 0.68, 0.16);
        ctx.fillStyle = '#3d2c7a';
        ctx.fill();
    },
    'rank-goat': trophy,
    'rank-star': (ctx) => {
        starPath(ctx, 0, 0.06, 0.98, 0.42);
        fillStroke(ctx, '#ffd24a');
        starPath(ctx, 0, 0.06, 0.5, 0.22);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fill();
    },
};

function drawIcon(ctx: CanvasRenderingContext2D, icon: string, fallback: string, cx: number, cy: number, radius: number, pal: Pal): void {
    const draw = ICONS[icon] ?? ICONS[fallback] ?? ICONS['rarity-star'];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(radius, radius);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.1;
    ctx.strokeStyle = INK;
    draw(ctx, pal);
    ctx.restore();
}

function drawLock(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(radius, radius);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#6f6b63';
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.arc(0, -0.12, 0.4, Math.PI, 0);
    ctx.stroke();
    ctx.lineWidth = 0.1;
    roundRect(ctx, -0.62, -0.1, 1.24, 0.98, 0.18);
    fillStroke(ctx, '#9b978f');
    ctx.fillStyle = '#5f5b55';
    ctx.beginPath();
    ctx.arc(0, 0.3, 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-0.05, 0.3, 0.1, 0.3);
    ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Illustration (fenêtre d'art)                                       */
/* ------------------------------------------------------------------ */

function drawScene(ctx: CanvasRenderingContext2D, item: OwnedCard, x: number, y: number, w: number, h: number, s: CardStyle): void {
    const { definition, owned } = item;
    const ink = owned ? INK : '#6f6b63';
    const cx = x + w / 2;
    const cy = y + h * 0.5;
    const sunX = x + w - 24;
    const sunY = y + 22;
    const pal: Pal = { main: s.main, light: mix(s.main, '#ffffff', 0.6) };

    ctx.save();
    roundRect(ctx, x, y, w, h, 6);
    ctx.clip();

    const sky = ctx.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, s.skyTop);
    sky.addColorStop(1, s.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);

    // rayons de lumière
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let i = 0; i < 7; i += 2) {
        const a = Math.PI * 0.5 + i * 0.2;
        ctx.beginPath();
        ctx.moveTo(sunX, sunY);
        ctx.lineTo(sunX + Math.cos(a) * 220, sunY + Math.sin(a) * 220);
        ctx.lineTo(sunX + Math.cos(a + 0.12) * 220, sunY + Math.sin(a + 0.12) * 220);
        ctx.closePath();
        ctx.fill();
    }

    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.fillStyle = s.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = owned ? '#fffdf0' : '#e3ded4';
    ctx.lineWidth = 1.5;
    drawCloud(ctx, x + 8, y + 10, 0.75);
    drawCloud(ctx, x + w - 52, y + 42, 0.5);

    // collines
    ctx.beginPath();
    ctx.moveTo(x, y + h - 26);
    ctx.bezierCurveTo(x + w * 0.28, y + h - 57, x + w * 0.48, y + h - 11, x + w * 0.73, y + h - 37);
    ctx.bezierCurveTo(x + w * 0.88, y + h - 53, x + w * 0.95, y + h - 39, x + w, y + h - 48);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = s.hill;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y + h - 12);
    ctx.bezierCurveTo(x + w * 0.24, y + h - 36, x + w * 0.51, y + h - 4, x + w * 0.76, y + h - 24);
    ctx.bezierCurveTo(x + w * 0.88, y + h - 34, x + w * 0.95, y + h - 24, x + w, y + h - 30);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = s.hillDark;
    ctx.fill();

    drawSparkle(ctx, x + 22, y + 48, 5, owned ? '#fff9d6' : '#eee9df');
    drawSparkle(ctx, x + w - 24, y + 68, 4, owned ? '#fff9d6' : '#eee9df');

    // médaillon central
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 46);
    glow.addColorStop(0, 'rgba(255,255,255,0.75)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 33, 0, Math.PI * 2);
    ctx.fillStyle = owned ? '#fff7df' : '#e0dcd2';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = owned ? s.accent : '#a8a39a';
    ctx.stroke();
    ctx.setLineDash([]);

    if (owned) {
        const fallback = RARITY_ICON[definition.rarity];
        drawIcon(ctx, definition.icon, fallback, cx, cy + 1, 21, pal);
    } else {
        drawLock(ctx, cx, cy + 1, 21);
    }

    // effet holo
    if (owned && s.holo) {
        const holo = ctx.createLinearGradient(x, y, x + w, y + h);
        holo.addColorStop(0, 'rgba(255,0,150,0)');
        holo.addColorStop(0.2, 'rgba(255,120,200,0.25)');
        holo.addColorStop(0.4, 'rgba(120,220,255,0.25)');
        holo.addColorStop(0.6, 'rgba(255,255,150,0.25)');
        holo.addColorStop(0.8, 'rgba(150,255,170,0.22)');
        holo.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = holo;
        ctx.fillRect(x, y, w, h);
        drawSparkle(ctx, x + 40, y + 30, 4, '#ffffffcc');
        drawSparkle(ctx, x + w - 40, y + h - 28, 5, '#ffffffcc');
        drawSparkle(ctx, x + w * 0.62, y + 16, 3, '#ffffffcc');
    }

    // reflet vitré
    ctx.beginPath();
    ctx.arc(cx - 20, cy - 21, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffffb0';
    ctx.fill();
    ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Carte                                                              */
/* ------------------------------------------------------------------ */

function drawCardAtBaseSize(ctx: CanvasRenderingContext2D, item: OwnedCard, x: number, y: number, cardNumber: number, total: number, christmasTree: Image): void {
    const { definition, owned } = item;
    const rarity = definition.rarity;
    const s = owned ? RARITY_STYLE[rarity] : LOCKED_STYLE;
    const w = CARD_WIDTH;
    const h = CARD_HEIGHT;
    const pal: Pal = { main: s.main, light: mix(s.main, '#ffffff', 0.6) };
    const rarityIcon = RARITY_ICON[rarity];

    ctx.save();
    ctx.textBaseline = 'middle';

    // --- cadre métallique ---
    ctx.shadowColor = '#523b2860';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = metalGradient(ctx, x, y, w, h, s.frame);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#5d6166';
    roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, 13.5);
    ctx.stroke();

    // --- corps coloré ---
    const bx = x + 6, by = y + 6, bw = w - 12, bh = h - 12;
    const body = ctx.createLinearGradient(0, by, 0, by + bh);
    body.addColorStop(0, s.bodyTop);
    body.addColorStop(1, s.bodyBottom);
    roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.save();
    roundRect(ctx, bx, by, bw, bh, 9);
    ctx.clip();
    const shine = ctx.createRadialGradient(x + w * 0.3, y + h * 0.22, 4, x + w * 0.3, y + h * 0.22, h * 0.75);
    shine.addColorStop(0, 'rgba(255,255,255,0.4)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    ctx.lineWidth = 1;
    ctx.strokeStyle = s.accent + '99';
    roundRect(ctx, bx + 0.5, by + 0.5, bw - 1, bh - 1, 8.5);
    ctx.stroke();

    ctx.font = FONT(8, true);
    ctx.textAlign = 'left';
    const tabW = ctx.measureText(s.label).width + 18;
    const tabX = x + 11, tabY = y + 10, tabH = 11;
    poly(ctx, [[tabX + 3, tabY], [tabX + tabW, tabY], [tabX + tabW - 6, tabY + tabH], [tabX, tabY + tabH]]);
    const tabG = ctx.createLinearGradient(0, tabY, 0, tabY + tabH);
    tabG.addColorStop(0, '#ffffff');
    tabG.addColorStop(1, '#b9bec4');
    ctx.fillStyle = tabG;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#5d6166';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#3b3a3d';
    ctx.fillText(s.label, tabX + 7, tabY + tabH / 2 + 0.5);

    const badgeX = x + w - 22, badgeY = y + 25;
    const maxTitleW = badgeX - 16 - (x + 12);
    let minSize = 20;
    let maxSize = 30;
    while (minSize < maxSize) {
        const midSize = Math.ceil((minSize + maxSize) / 2);
        ctx.font = FONT(midSize / 2, true);
        if (measureCardText(ctx, definition.title) <= maxTitleW) minSize = midSize;
        else maxSize = midSize - 1;
    }
    const size = minSize / 2;
    ctx.font = FONT(size, true);
    ctx.fillStyle = owned ? TEXT : '#6f6b63';
    ctx.textAlign = 'left';
    drawTextWithEmojis(ctx, fitCardText(ctx, definition.title, maxTitleW), x + 12, y + 32, christmasTree);

    ctx.beginPath();
    ctx.arc(badgeX, badgeY, 13, 0, Math.PI * 2);
    const bg = ctx.createRadialGradient(badgeX - 4, badgeY - 4, 2, badgeX, badgeY, 13);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(1, mix(s.bodyBottom.startsWith('#') ? s.bodyBottom : '#dddddd', '#ffffff', 0.5));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = owned ? INK : '#77736b';
    ctx.stroke();
    if (owned) drawIcon(ctx, rarityIcon, rarityIcon, badgeX, badgeY + 0.5, 8, pal);
    else drawLock(ctx, badgeX, badgeY, 8);

    const frameX = x + 11, frameY = y + 43, frameW = w - 22, frameH = 102;
    roundRect(ctx, frameX, frameY, frameW, frameH, 8);
    ctx.fillStyle = metalGradient(ctx, frameX, frameY, frameW, frameH, ['#f4f5f6', '#9da3aa', '#dcdfe2']);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#5d6166';
    ctx.stroke();
    const artX = frameX + 3, artY = frameY + 3, artW = frameW - 6, artH = frameH - 6;
    drawScene(ctx, item, artX, artY, artW, artH, s);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = owned ? INK : '#77736b';
    roundRect(ctx, artX, artY, artW, artH, 6);
    ctx.stroke();

    const ix0 = x + 8, ix1 = x + w - 8, iy = y + 149, ih = 12;
    poly(ctx, [
        [ix0, iy + ih / 2], [ix0 + 5, iy], [ix1 - 5, iy],
        [ix1, iy + ih / 2], [ix1 - 5, iy + ih], [ix0 + 5, iy + ih],
    ]);
    const barG = ctx.createLinearGradient(0, iy, 0, iy + ih);
    barG.addColorStop(0, '#f7f8f9');
    barG.addColorStop(0.5, '#aeb3b9');
    barG.addColorStop(1, '#e6e8ea');
    ctx.fillStyle = barG;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#5d6166';
    ctx.stroke();
    const num = String(cardNumber).padStart(3, '0');
    const rarityName = s.label.charAt(0) + s.label.slice(1).toLowerCase();
    ctx.font = FONT(7.5, true);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4a4a4d';
    ctx.fillText(owned ? `N° ${num}  ·  Carte ${rarityName}` : `N° ${num}  ·  Carte verrouillée`, x + w / 2, iy + ih / 2 + 0.5);

    const px = x + 12, py = y + 167, pw = w - 24, ph = 54;
    roundRect(ctx, px, py, pw, ph, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = s.accent + '55';
    ctx.stroke();

    ctx.font = FONT(10);
    ctx.fillStyle = owned ? '#4d3b2b' : '#7d786f';
    ctx.textAlign = 'center';
    const description = owned ? definition.description : '???';
    const maxLineW = pw - 12;
    const lines = wrapCardText(ctx, description, maxLineW);
    const shown = lines.slice(0, 4);
    if (lines.length > 4) shown[3] = fitCardText(ctx, `${shown[3]}…`, maxLineW);
    const lh = 12.5;
    const startY = py + ph / 2 - ((shown.length - 1) * lh) / 2;
    shown.forEach((line, i) => drawTextWithEmojis(ctx, line, x + w / 2, startY + i * lh, christmasTree));

    const fy = y + h - 26;
    ctx.beginPath();
    ctx.moveTo(x + 12, fy);
    ctx.lineTo(x + w - 12, fy);
    ctx.lineWidth = 1;
    ctx.strokeStyle = s.accent + '66';
    ctx.stroke();
    ctx.font = FONT(8.5, true);
    ctx.textAlign = 'left';
    ctx.fillStyle = owned ? '#4d3b2b' : '#77736b';
    ctx.fillText(`${num}/${String(total).padStart(3, '0')}`, x + 14, y + h - 16);
    if (owned) drawIcon(ctx, rarityIcon, rarityIcon, x + w - 20, y + h - 16, 6.5, pal);
    else drawLock(ctx, x + w - 20, y + h - 16, 6.5);

    ctx.restore();
}

function drawCard(ctx: CanvasRenderingContext2D, item: OwnedCard, x: number, y: number, cardNumber: number, total: number, christmasTree: Image): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(CARD_SCALE, CARD_SCALE);
    drawCardAtBaseSize(ctx, item, 0, 0, cardNumber, total, christmasTree);
    ctx.restore();
}

export function drawCardPreview(ctx: CanvasRenderingContext2D, item: OwnedCard, x: number, y: number, w: number, h: number): void {
    const style = RARITY_STYLE[item.definition.rarity];
    ctx.save();
    ctx.shadowColor = '#080b1450';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = metalGradient(ctx, x, y, w, h, style.frame);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    const inset = 3;
    const artX = x + inset, artY = y + inset, artW = w - inset * 2, artH = h - inset * 2;
    drawScene(ctx, item, artX, artY, artW, artH, style);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = style.accent;
    roundRect(ctx, artX, artY, artW, artH, 6);
    ctx.stroke();
    ctx.restore();
}

export async function renderCardCollection(cards: OwnedCard[], catalogue: OwnedCard[] = cards): Promise<Buffer> {
    ensureFonts();
    const christmasTree = await loadImage(assetPath('images', 'emoji', '1f384.svg'));
    const cardNumbers = new Map(catalogue.map((item, index) => [item.definition.key, index + 1]));
    const canvas = createCanvas(WIDTH, HEIGHT);
    const ctx = canvas.getContext('2d');
    for (let index = 0; index < cards.length; index++) {
        const column = index % COLUMNS;
        const row = Math.floor(index / COLUMNS);
        const x = MARGIN_X + column * (DISPLAY_CARD_WIDTH + GAP);
        const y = MARGIN_Y + row * (DISPLAY_CARD_HEIGHT + GAP);
        drawCard(ctx, cards[index], x, y, cardNumbers.get(cards[index].definition.key) ?? index + 1, catalogue.length, christmasTree);
    }
    return canvas.toBuffer('image/png');
}