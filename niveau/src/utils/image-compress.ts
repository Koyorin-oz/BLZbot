// DESTINATION: niveau/src/utils/image-compress.ts   (port TypeScript de l'ancien image-compress.js, logique identique)
import sharp from 'sharp';

type OutputFormat = 'jpeg' | 'png';

async function compress(
    inputBuffer: Buffer,
    limitKo: number,
    format: OutputFormat,
): Promise<Buffer> {
    const limitBytes = limitKo * 1024;
    for (let attempt = 0; attempt < 24; attempt++) {
        const scaleStep = format === 'png' ? attempt : Math.floor(attempt / 3);
        const resolution = Math.max(64, Math.floor(1920 * 0.75 ** scaleStep));
        const quality = 90 - (attempt % 3) * 15;
        const image = sharp(inputBuffer).resize({ width: resolution, height: resolution, fit: 'inside', withoutEnlargement: true });
        const out = format === 'png'
            ? await image.png({ compressionLevel: 9 }).toBuffer()
            : await image.jpeg({ quality, mozjpeg: true }).toBuffer();
        if (out.length <= limitBytes) return out;
    }
    throw new Error(`Impossible de compresser l’image sous ${limitKo} Ko.`);
}

/**
 * Convertit une image en JPEG et la compresse pour passer sous une limite de poids.
 * @param inputBuffer image d'origine
 * @param limitKo limite en Ko (256 par défaut : limite des icônes de rôle Discord)
 */
export async function compressToJpeg(inputBuffer: Buffer, limitKo = 256): Promise<Buffer> {
    return compress(inputBuffer, limitKo, 'jpeg');
}

/** Compresse en PNG les icônes transparentes afin de conserver leur canal alpha. */
export async function compressForRoleIcon(inputBuffer: Buffer, limitKo = 256): Promise<Buffer> {
    const { hasAlpha } = await sharp(inputBuffer).metadata();
    return compress(inputBuffer, limitKo, hasAlpha ? 'png' : 'jpeg');
}