/**
 * Liste tous les assets attendus (slugs) : présents / manquants, et alerte si la taille s'éloigne de la recommandation.
 * Usage : npm run assets:check            (tout)
 *         npm run assets:check -- --missing   (uniquement ceux qui manquent)
 *         npm run assets:check -- --p1        (uniquement la priorité 1)
 */
import { loadImage } from 'canvas';
import { ASSETS, assetFile } from '../../niveau/src/render/assets';

const onlyMissing = process.argv.includes('--missing');
const onlyP1 = process.argv.includes('--p1');

async function main(): Promise<void> {
    let present = 0, missing = 0;
    const lines: string[] = [];
    for (const a of ASSETS) {
        if (onlyP1 && a.priority !== 1) continue;
        const file = assetFile(a.slug);
        let note = '';
        if (file && a.kind !== 'font' && a.w && a.h) {
            try {
                const img = await loadImage(file);
                const ratio = img.width / img.height, want = a.w / a.h;
                note = `${img.width}×${img.height}`;
                if (Math.abs(ratio - want) / want > 0.15 && a.kind !== 'background') note += `  ⚠ ratio ${ratio.toFixed(2)} (attendu ~${want.toFixed(2)})`;
                if (a.kind === 'icon' && Math.max(img.width, img.height) < (a.w ?? 0) / 2) note += '  ⚠ petite résolution';
            } catch { note = '⚠ image illisible'; }
        }
        if (file) present++; else missing++;
        if (onlyMissing && file) continue;
        const size = a.w ? `${a.w}×${a.h}` : '—';
        lines.push(`${file ? '✔' : '✘'} P${a.priority}  ${a.slug.padEnd(22)} ${size.padEnd(10)} ${a.kind.padEnd(10)} ${file ? note : a.use}`);
    }
    console.log(lines.join('\n'));
    console.log(`\n${present} présent(s), ${missing} manquant(s) — images : niveau/src/assets/images/<slug>.png · polices : niveau/src/assets/fonts/<slug>.ttf`);
    console.log('Les assets manquants ne bloquent rien : le canvas dessine un équivalent.');
}

main().catch((e) => { console.error(e); process.exit(1); });