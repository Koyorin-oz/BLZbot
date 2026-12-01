// DESTINATION: niveau/src/render/rankmap.ts
import { createCanvas } from 'canvas';
import { RANKS, rankMaxLevel, rankMinLevel, RankCondition } from '../config/ranks';
import { FONT, TITLE, drawRankEmblem, ensureFonts, roundRect, wrapLines } from './common';
import { drawBackground } from './theme';

const fmtN = (n: number): string => n.toLocaleString('fr-FR');

export function describeCondition(c: RankCondition): string[] {
    const out = [`${fmtN(c.starss)} starss à payer`];
    if (c.messages) out.push(`${fmtN(c.messages)} messages envoyés`);
    if (c.voiceHours) out.push(`${c.voiceHours} h en vocal`);
    if (c.streakRecord) out.push(`Record de streak : ${c.streakRecord} jours`);
    if (c.questsPct) out.push(`${c.questsPct} % des quêtes terminées`);
    if (c.mythicPct) out.push(`${c.mythicPct} % des quêtes mythiques`);
    if (c.groupLevel) out.push(`Groupe niveau ${c.groupLevel}`);
    if (c.starQuests) out.push('Les 4 quêtes STAR terminées');
    return out;
}

/** Carte de tous les rangs : niveaux, XP par niveau et conditions de passage. */
export async function renderRankMap(currentRankIndex: number): Promise<Buffer> {
    ensureFonts();
    const cols = 3, cellW = 470, cellH = 350, pad = 20, header = 90;
    const rows = Math.ceil(RANKS.length / cols);
    const W = cols * cellW + (cols + 1) * pad;
    const H = header + rows * cellH + (rows + 1) * pad;
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    await drawBackground(ctx, W, H, 'bg-profile', ['#54151a', '#260b12'], 0.45);
    ctx.fillStyle = '#ffffff';
    ctx.font = TITLE(38);
    ctx.textAlign = 'left';
    ctx.fillText('Carte des rangs', pad + 10, 58);

    for (const [i, r] of RANKS.entries()) {
        const x = pad + (i % cols) * (cellW + pad);
        const y = header + pad + Math.floor(i / cols) * (cellH + pad);
        ctx.fillStyle = i === currentRankIndex ? '#2a2f52' : '#1c2038';
        roundRect(ctx, x, y, cellW, cellH, 20);
        ctx.fill();
        if (i === currentRankIndex) { ctx.lineWidth = 3; ctx.strokeStyle = r.color; ctx.stroke(); }
        await drawRankEmblem(ctx, x + 52, y + 56, 62, { key: r.key, color: r.color, name: r.name });
        ctx.textAlign = 'left';
        ctx.fillStyle = r.color;
        ctx.font = FONT(28, true);
        ctx.fillText(r.name + (i === currentRankIndex ? '  (toi)' : ''), x + 100, y + 48);
        ctx.fillStyle = '#b8bfdc';
        ctx.font = FONT(17);
        const max = rankMaxLevel(i);
        ctx.fillText(i === 0 ? 'Niveaux 0 à 4' : `Niveaux ${rankMinLevel(i)}${Number.isFinite(max) ? ` à ${max}` : '+'}`, x + 100, y + 76);
        const xpTxt = r.key === 'sans-rang'
            ? '10 à 40 XP par niveau (niveaux 1 à 4)'
            : r.key === 'bronze'
                ? 'Niveau 5 : 50 XP · niveaux 6-10 : 75 XP'
                : r.segments.filter(([, , c]) => c > 0).map(([a, b, c]) => `${a}${Number.isFinite(b) ? `-${b}` : '+'} : ${fmtN(c)} XP`).join('  ·  ');
        ctx.font = FONT(14);
        ctx.fillText(wrapLines(ctx, xpTxt, cellW - 40)[0] ?? '', x + 24, y + 112);
        const second = wrapLines(ctx, xpTxt, cellW - 40)[1];
        if (second) ctx.fillText(second, x + 24, y + 132);

        ctx.fillStyle = '#ffd166';
        ctx.font = FONT(16, true);
        ctx.fillText(r.key === 'sans-rang' ? 'Attribution automatique :' : r.exit ? 'Pour passer au rang suivant :' : 'Rang maximum', x + 24, y + 166);
        ctx.fillStyle = '#ffffff';
        ctx.font = FONT(15);
        let yy = y + 190;
        const conditions = r.key === 'sans-rang'
            ? ['Bronze au niveau 5 ; aucun rôle avant ce niveau']
            : r.exit ? describeCondition(r.exit) : ['Aucune limite : 30 000 XP par niveau'];
        for (const line of conditions) {
            for (const l of wrapLines(ctx, `• ${line}`, cellW - 48)) { ctx.fillText(l, x + 24, yy); yy += 20; }
        }
    }
    return canvas.toBuffer('image/png');
}