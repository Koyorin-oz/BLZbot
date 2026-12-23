// DESTINATION: niveau/src/render/noel.ts
/** Canvas de l'event Noël : quête commune (vraie barre de progression), traîneau, quêtes individuelles. */
import { createCanvas } from 'canvas';
import { FONT, TITLE, ensureFonts, roundRect, wrapLines } from './common';
import { PALETTE, StarState, chip, drawBackground, drawIcon, drawOverlay, drawProgressBar, drawStar, panel, text } from './theme';

export type DayStatus = 'success' | 'failed' | 'open' | 'future';
const toStar = (s: DayStatus): StarState => (s === 'success' ? 'yellow' : s === 'failed' ? 'lost' : 'empty');
const fmt = (n: number): string => Math.floor(n).toLocaleString('fr-FR');

// ───────────────────────── Quête commune du jour ─────────────────────────
export interface CommonCanvasInput {
    day: number;
    days: number;
    title: string;
    value: number;
    goal: number;
    unit: string;
    mode: 'reach' | 'limit' | 'final';
    status: 'open' | 'success' | 'failed';
    statuses: DayStatus[];
    yellow: number;
}

export async function renderNoelCommon(d: CommonCanvasInput): Promise<Buffer> {
    ensureFonts();
    const W = 1000, H = 420;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-noel-common', ['#3a0f14', '#0f2a1d'], 0.38);

    // En-tête
    text(ctx, 'QUÊTE COMMUNE', 50, 52, { size: 18, color: PALETTE.muted, bold: true });
    text(ctx, `Jour ${d.day} / ${d.days}`, 50, 98, { size: 42, title: true });
    const label = d.status === 'success' ? 'RÉUSSIE' : d.status === 'failed' ? 'PERDUE' : 'EN COURS';
    const color = d.status === 'success' ? PALETTE.ok : d.status === 'failed' ? PALETTE.bad : PALETTE.gold;
    ctx.font = FONT(20, true);
    const cw = ctx.measureText(label).width + 34;
    chip(ctx, label, W - 50 - cw, 52, color);

    // Intitulé (2 lignes max)
    ctx.font = FONT(26);
    wrapLines(ctx, d.title, W - 100).slice(0, 2).forEach((l, i) => text(ctx, l, 50, 150 + i * 34, { size: 26 }));

    // Barre de progression
    const isLimit = d.mode === 'limit';
    const isFinal = d.mode === 'final';
    const ratio = isFinal ? d.value / 100 : d.value / d.goal;
    const over = isLimit && d.value >= d.goal;
    const barY = 228, barH = 58;
    let from: string = '#c0392b', to: string = '#f1c40f';
    if (d.status === 'success' || (!isLimit && ratio >= 1)) { from = '#1e8449'; to = '#57f287'; }
    if (isLimit) { from = over ? '#922b21' : '#1e8449'; to = over ? '#ed4245' : ratio > 0.7 ? '#f1c40f' : '#57f287'; }
    if (d.status === 'failed') { from = '#5a1a1a'; to = '#ed4245'; }
    drawProgressBar(ctx, {
        x: 50, y: barY, w: 900, h: barH, ratio: Math.min(1, ratio), from, to, glow: d.status !== 'failed',
        ticks: isLimit ? [] : [0.25, 0.5, 0.75],
        threshold: isFinal ? { ratio: d.goal / 100, color: '#ffffff' } : undefined,
    });
    const pct = isFinal ? d.value : Math.min(100, ratio * 100);
    const barLabel = isLimit ? `${fmt(d.value)} sur ${fmt(d.goal - 1)} max` : `${pct.toFixed(isFinal ? 1 : 0)} %`;
    ctx.font = FONT(26, true);
    const lw = ctx.measureText(barLabel).width + 30;
    ctx.fillStyle = '#000000aa';
    roundRect(ctx, 500 - lw / 2, barY + 10, lw, 38, 19);
    ctx.fill();
    text(ctx, barLabel, 500, barY + 38, { size: 26, bold: true, align: 'center' });

    // Valeurs
    const target = isLimit ? `moins de ${fmt(d.goal)}` : isFinal ? `au moins ${d.goal} %` : fmt(d.goal);
    text(ctx, isFinal ? `${d.value.toFixed(1)} % ${d.unit === '%' ? 'des messages' : d.unit}` : `${fmt(d.value)} / ${target} ${d.unit}`, 50, 322, { size: 28, bold: true });
    const remaining = isLimit ? Math.max(0, d.goal - 1 - d.value) : isFinal ? Math.max(0, d.goal - d.value) : Math.max(0, d.goal - d.value);
    text(ctx, isLimit ? (over ? 'Limite dépassée' : `Marge restante : ${fmt(remaining)}`) : d.status === 'success' ? 'Objectif atteint !' : `Il reste ${isFinal ? remaining.toFixed(1) + ' %' : fmt(remaining)}`, W - 50, 322, { size: 22, color: PALETTE.muted, align: 'right' });

    // Piste des 24 étoiles communes
    const left = 50, right = W - 50, y = 376;
    const step = (right - left) / 23;
    for (let i = 0; i < 24; i++) {
        const st = d.statuses[i] ?? 'future';
        await drawStar(ctx, left + i * step, y, 12, toStar(st));
        if (i + 1 === d.day && st === 'open') {
            ctx.strokeStyle = PALETTE.gold;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(left + i * step, y, 19, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    await drawOverlay(ctx, W, H, 'noel-snow');
    return canvas.toBuffer('image/png');
}

// ───────────────────────── Traîneau ─────────────────────────
export interface SleighInput {
    yellow: number;
    days: number;
    statuses: DayStatus[];
    mine: number;
    projected: number;
    totalRed: number;
    questLine?: { title: string; value: number; goal: number; unit: string; limit: boolean };
}

function drawVectorSleigh(ctx: import('canvas').CanvasRenderingContext2D, x: number, y: number, w: number, repair: number): void {
    const k = w / 600;
    const warm = repair >= 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.globalAlpha = 0.45 + 0.55 * repair;

    // Patins courbes et leurs supports.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#241014';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(38, 282); ctx.lineTo(495, 282);
    ctx.bezierCurveTo(568, 282, 588, 244, 560, 198);
    ctx.stroke();
    ctx.strokeStyle = warm ? '#f5d477' : '#9a7b72';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(38, 274); ctx.lineTo(495, 274);
    ctx.bezierCurveTo(556, 274, 570, 244, 542, 205);
    ctx.stroke();
    ctx.strokeStyle = '#d1aa55';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(156, 258); ctx.lineTo(166, 218);
    ctx.moveTo(420, 260); ctx.lineTo(432, 216);
    ctx.stroke();

    // Coque rouge bordée d'or.
    const g = ctx.createLinearGradient(0, 126, 0, 236);
    g.addColorStop(0, warm ? '#f04b3e' : '#a9473d');
    g.addColorStop(0.55, warm ? '#c72e25' : '#7b302b');
    g.addColorStop(1, warm ? '#781a18' : '#42191a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(70, 142);
    ctx.lineTo(446, 142);
    ctx.bezierCurveTo(506, 142, 546, 171, 551, 206);
    ctx.lineTo(513, 232);
    ctx.lineTo(150, 232);
    ctx.bezierCurveTo(104, 232, 76, 212, 62, 184);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = warm ? '#f6d675' : '#aa8a72';
    ctx.lineWidth = 8;
    ctx.stroke();

    // Flanc décoratif.
    ctx.strokeStyle = '#f1ca68';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(105, 202);
    ctx.bezierCurveTo(184, 218, 350, 217, 496, 202);
    ctx.stroke();
    ctx.fillStyle = '#ffd978';
    for (const [cx, cy] of [[128, 183], [475, 184]]) {
        ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    }

    // Dossier haut et assise.
    ctx.fillStyle = '#651d1b';
    ctx.strokeStyle = '#f1ca68';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(91, 147); ctx.lineTo(91, 100);
    ctx.quadraticCurveTo(91, 82, 110, 82);
    ctx.lineTo(167, 82); ctx.quadraticCurveTo(181, 82, 181, 98);
    ctx.lineTo(181, 145); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#d9382d';
    ctx.beginPath();
    ctx.moveTo(109, 133); ctx.lineTo(166, 133);
    ctx.lineTo(166, 146); ctx.lineTo(109, 146); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f1ca68';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(112, 145); ctx.lineTo(197, 145);
    ctx.quadraticCurveTo(208, 145, 216, 155);
    ctx.stroke();

    // Cadeaux attachés dans la luge.
    if (repair > 0.2) {
        const gifts = [
            { x: 218, y: 92, w: 62, h: 54, color: '#23734a' },
            { x: 285, y: 74, w: 70, h: 72, color: '#3562a6' },
            { x: 362, y: 100, w: 58, h: 46, color: '#e5ad39' },
        ].slice(0, Math.max(1, Math.ceil(repair * 3)));
        for (const gift of gifts) {
            ctx.fillStyle = gift.color;
            ctx.strokeStyle = '#f7d67c';
            ctx.lineWidth = 3;
            roundRect(ctx, gift.x, gift.y, gift.w, gift.h, 7);
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#f7d67c';
            ctx.fillRect(gift.x + gift.w * 0.42, gift.y, 8, gift.h);
            ctx.fillRect(gift.x, gift.y + gift.h * 0.35, gift.w, 7);
            ctx.beginPath();
            ctx.ellipse(gift.x + gift.w * 0.42, gift.y - 2, 11, 6, -0.5, 0, Math.PI * 2);
            ctx.ellipse(gift.x + gift.w * 0.58, gift.y - 2, 11, 6, 0.5, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // Fissure du traîneau tant qu'il n'est pas entièrement réparé.
    if (!warm) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#351316';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(457, 144); ctx.lineTo(438, 170); ctx.lineTo(459, 190); ctx.lineTo(442, 213);
        ctx.stroke();
    }
    ctx.restore();
}

export async function renderSleigh(d: SleighInput): Promise<Buffer> {
    ensureFonts();
    const W = 1000, H = 520;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);
    text(ctx, 'LE TRAÎNEAU DU PÈRE NOËL', 50, 56, { size: 34, title: true });
    const repair = d.yellow / d.days;

    // Traîneau : image fournie (cassé / réparé) sinon dessin vectoriel
    const slug = d.yellow >= d.days ? 'noel-sleigh' : 'noel-sleigh-broken';
    const drawn = await drawIcon(ctx, slug, 270, 235, 460);
    if (!drawn) {
        const alt = d.yellow >= d.days ? false : await drawIcon(ctx, 'noel-sleigh', 270, 235, 460);
        if (!alt) drawVectorSleigh(ctx, 40, 120, 460, repair);
    }

    // Grille 6×4 d'étoiles communes
    panel(ctx, 540, 90, 410, 270, { r: 24 });
    const cols = 6;
    for (let i = 0; i < d.days; i++) {
        const cx = 586 + (i % cols) * 64, cy = 138 + Math.floor(i / cols) * 62;
        await drawStar(ctx, cx, cy, 19, toStar(d.statuses[i] ?? 'future'));
    }

    // Barre de réparation
    text(ctx, `Réparation : ${d.yellow} / ${d.days} étoiles communes`, 50, 400, { size: 24, bold: true });
    drawProgressBar(ctx, { x: 50, y: 414, w: 900, h: 38, ratio: repair, from: '#c0392b', to: '#f1c40f', glow: true });
    text(ctx, `${Math.round(repair * 100)} %`, 500, 442, { size: 22, bold: true, align: 'center' });

    // Étoiles rouges
    await drawStar(ctx, 66, 488, 14, 'red');
    text(ctx, `Tes étoiles rouges : ${fmt(d.mine)}  →  ${fmt(d.projected)} ouvertes le 25 décembre 2026`, 92, 495, { size: 22 });
    text(ctx, `Dans le traîneau : ${fmt(d.totalRed)}`, W - 35, 495, { size: 22, color: PALETTE.muted, align: 'right' });
    await drawOverlay(ctx, W, H, 'noel-snow');
    return canvas.toBuffer('image/png');
}

// ───────────────────────── Quêtes individuelles ─────────────────────────
export interface NoelSlotInput { title: string; progress: number; goal: number; starss: number; red: number }
export interface NoelQuestsInput {
    slots: NoelSlotInput[];
    red: number;
    achievements: Array<{ slug: string; label: string; owned: boolean }>;
}

export async function renderNoelQuests(d: NoelQuestsInput): Promise<Buffer> {
    ensureFonts();
    const W = 1000, H = 520;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-noel-quests', ['#3a0f14', '#0f2a1d'], 0.4);
    text(ctx, 'TES QUÊTES DE NOËL', 50, 56, { size: 34, title: true });
    const redStarsLabel = `${fmt(d.red)} étoiles rouges`;
    const redStarsRight = W - 50;
    const redStarRadius = 15;
    const redStarGap = 10;
    ctx.font = FONT(22, true);
    const redStarsLabelWidth = ctx.measureText(redStarsLabel).width;
    await drawStar(ctx, redStarsRight - redStarsLabelWidth - redStarGap - redStarRadius * 1.1, 42, redStarRadius, 'red');
    text(ctx, redStarsLabel, redStarsRight, 50, { size: 22, bold: true, align: 'right' });

    for (let i = 0; i < d.slots.length; i++) {
        const s = d.slots[i];
        const y = 84 + i * 112;
        panel(ctx, 40, y, 920, 98, { r: 22 });
        text(ctx, `${i + 1}`, 72, y + 60, { size: 40, title: true, color: PALETTE.gold, align: 'center' });
        text(ctx, s.title, 110, y + 36, { size: 22, bold: true, maxWidth: 560 });
        drawProgressBar(ctx, { x: 110, y: y + 52, w: 560, h: 28, ratio: s.progress / s.goal, from: '#c0392b', to: '#f1c40f', glow: true });
        text(ctx, `${fmt(s.progress)} / ${fmt(s.goal)}`, 390, y + 73, { size: 18, bold: true, align: 'center' });
        text(ctx, `${fmt(s.starss)} starss`, 940, y + 40, { size: 20, bold: true, color: PALETTE.gold, align: 'right' });
        await drawStar(ctx, 656 + 130, y + 66, 13, 'red');
        text(ctx, `+ ${s.red}`, 940, y + 74, { size: 20, bold: true, align: 'right' });
    }

    // Succès exclusifs de l'event
    text(ctx, 'SUCCÈS DE NOËL', 50, 452, { size: 16, bold: true, color: PALETTE.muted });
    for (let i = 0; i < d.achievements.length; i++) {
        const a = d.achievements[i];
        const cx = 70 + i * 74, cy = 484;
        ctx.save();
        ctx.globalAlpha = a.owned ? 1 : 0.28;
        const ok = await drawIcon(ctx, a.slug, cx, cy, 44);
        if (!ok) {
            ctx.fillStyle = a.owned ? '#ffd166' : '#ffffff';
            ctx.beginPath();
            ctx.arc(cx, cy, 20, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#10131c';
            ctx.font = TITLE(22);
            ctx.textAlign = 'center';
            ctx.fillText(a.owned ? '✓' : '·', cx, cy + 8);
        }
        ctx.restore();
    }
    text(ctx, `${d.achievements.filter((a) => a.owned).length} / ${d.achievements.length}`, 70 + d.achievements.length * 74, 491, { size: 20, bold: true, color: PALETTE.muted });
    await drawOverlay(ctx, W, H, 'noel-snow');
    return canvas.toBuffer('image/png');
}