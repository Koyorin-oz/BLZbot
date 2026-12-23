// DESTINATION: niveau/src/utils/image-compress.ts   (port TypeScript de l'ancien image-compress.js, logique identique)
import sharp from 'sharp';

type OutputFormat = 'jpeg' | 'webp';

async function compress(
    inputBuffer: Buffer,
    limitKo: number,
    format: OutputFormat,
): Promise<Buffer> {
    const limitBytes = limitKo * 1024;
    let quality = 90;
    let resolution = 1920;
    let out: Buffer = inputBuffer;
    for (let attempt = 1; attempt <= 5; attempt++) {
        const image = sharp(inputBuffer).resize({ width: resolution, height: resolution, fit: 'inside', withoutEnlargement: true });
        out = format === 'webp'
            ? await image.webp({ quality, alphaQuality: 100 }).toBuffer()
            : await image.jpeg({ quality, mozjpeg: true }).toBuffer();
        if (out.length <= limitBytes) return out;
        quality -= 15;
        if (quality < 50) {
            resolution = Math.floor(resolution * 0.75);
            quality = 60;
        }
    }
    return out;
}

/**
 * Convertit une image en JPEG et la compresse pour passer sous une limite de poids.
 * @param inputBuffer image d'origine
 * @param limitKo limite en Ko (256 par défaut : limite des icônes de rôle Discord)
 */
export async function compressToJpeg(inputBuffer: Buffer, limitKo = 256): Promise<Buffer> {
    return compress(inputBuffer, limitKo, 'jpeg');
}

/** Compresse les icônes en conservant la transparence des formats qui possèdent un canal alpha. */
export async function compressForRoleIcon(inputBuffer: Buffer, limitKo = 256): Promise<Buffer> {
    const { hasAlpha } = await sharp(inputBuffer).metadata();
    return compress(inputBuffer, limitKo, hasAlpha ? 'webp' : 'jpeg');
}