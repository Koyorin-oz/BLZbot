// DESTINATION: niveau/src/render/assets.ts
/**
 * REGISTRE DES ASSETS — chaque image / police a un SLUG.
 *   Image : dépose  niveau/src/assets/images/<slug>.png   (ou .jpg / .jpeg / .webp)
 *   Police: dépose  niveau/src/assets/fonts/<slug>.ttf    (ou .otf)
 * Aucun code à modifier : le fichier est détecté automatiquement. S'il manque, le canvas dessine un équivalent
 * (dégradé, écusson, étoile vectorielle…), donc le bot fonctionne sans AUCUN asset.
 * `npm run assets:check` affiche ce qui est présent / manquant ; `npm run assets:preview` génère des aperçus.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Image, loadImage } from 'canvas';

const ROOT = path.join(__dirname, '..', 'assets');
const IMAGES = path.join(ROOT, 'images');
const FONTS = path.join(ROOT, 'fonts');

export type AssetKind = 'background' | 'icon' | 'overlay' | 'font';
export type Priority = 1 | 2 | 3; // 1 = le plus visible

export interface AssetSpec {
    slug: string;
    kind: AssetKind;
    /** Taille recommandée en pixels (les fonds sont recadrés en « cover », les icônes réduites en « contain »). */
    w?: number;
    h?: number;
    priority: Priority;
    /** Où il est utilisé. */
    use: string;
    /** Conseil de création. */
    hint: string;
}

const bg = (slug: string, w: number, h: number, priority: Priority, use: string, hint = 'Sombre / peu contrasté : du texte clair est posé dessus. JPG ou PNG.'): AssetSpec =>
    ({ slug, kind: 'background', w, h, priority, use, hint });
const icon = (slug: string, size: number, priority: Priority, use: string, hint = 'PNG transparent, sujet centré avec ~8 % de marge.'): AssetSpec =>
    ({ slug, kind: 'icon', w: size, h: size, priority, use, hint });

const RANK_SLUGS = ['bronze', 'argent', 'or', 'platine', 'diamant', 'emeraude', 'rubis', 'amethyste', 'titane', 'legendaire', 'mythique', 'master', 'goat', 'star'] as const;
const RANK_LABEL: Record<(typeof RANK_SLUGS)[number], string> = {
    bronze: 'Bronze', argent: 'Argent', or: 'Or', platine: 'Platine', diamant: 'Diamant', emeraude: 'Émeraude', rubis: 'Rubis',
    amethyste: 'Améthyste', titane: 'Titane', legendaire: 'Légendaire', mythique: 'Mythique', master: 'Master', goat: 'GOAT', star: 'STAR',
};
const NOEL_ACH = [['ach-voice30', 'Rester 30 min en vocal'], ['ach-msg50', 'Envoyer 50 messages'], ['ach-minigame', 'Gagner un mini-jeu'],
    ['ach-voicemsg3', '3 messages vocaux'], ['ach-levelup', 'Gagner un niveau'], ['ach-image', 'Image dans médias']] as const;
const RARITIES = ['commune', 'rare', 'epique', 'legendaire', 'mythique', 'star'] as const;

export const ASSETS: AssetSpec[] = [
    // ── Fonds (les plus rentables visuellement) ──
    bg('bg-profile', 1000, 560, 1, '/profil'),
    bg('bg-noel-common', 1000, 420, 1, 'Quête commune de Noël (salon de suivi, mis à jour en direct)', 'Ambiance Noël sombre (rouge/vert profond, neige discrète). Garde la zone centrale calme : la barre de progression y passe.'),
    bg('bg-noel-sleigh', 1000, 520, 2, '/noel traineau', 'Ciel nocturne / neige. Le traîneau et les 24 étoiles sont dessinés dessus.'),
    bg('bg-noel-quests', 1000, 460, 2, '/noel quetes'),
    bg('bg-shop', 1000, 420, 1, '/boutique'),
    bg('bg-quests', 1000, 760, 2, 'Menu Quêtes du profil'),
    bg('bg-leaderboard', 1000, 800, 2, '/classement'),
    bg('bg-group', 1000, 480, 2, 'Carte de groupe (/groupe info, bouton Groupe)'),
    bg('bg-rankmap', 1490, 1960, 3, 'Carte des rangs', 'Très grand format ; une texture sombre répétable suffit.'),
    bg('bg-calendar', 1000, 720, 2, 'Calendrier de l’Avent'),
    bg('bg-announce', 900, 300, 2, 'Annonces de niveau / de rang', 'Bandeau horizontal ; l’avatar est à gauche, le texte à droite.'),
    // ── Emblèmes de rang ──
    ...RANK_SLUGS.map((r) => icon(`rank-${r}`, 256, 1, `Emblème du rang ${RANK_LABEL[r]} (profil, carte des rangs, annonces)`, 'PNG transparent 256×256, style cohérent entre les 14 rangs (même forme, matière différente).')),
    // ── Icônes générales ──
    icon('icon-star-yellow', 128, 1, 'Étoiles communes de Noël (barre d’étoiles, traîneau)'),
    icon('icon-star-red', 128, 1, 'Étoiles rouges de Noël'),
    icon('icon-starss', 128, 1, 'Monnaie « starss » (boutique, classement, profil)'),
    icon('icon-boost-xp', 128, 1, 'Boost X2 XP (boutique)'),
    icon('icon-boost-starss', 128, 1, 'Boost X2 starss (boutique)'),
    icon('icon-xp', 128, 3, 'XP'),
    icon('icon-tp', 128, 3, 'Team Points'),
    icon('icon-streak', 128, 2, 'Flamme de streak (profil)'),
    icon('icon-lock', 128, 3, 'Verrouillé (jours futurs du calendrier, boutique)'),
    icon('icon-check', 128, 3, 'Validé / ouvert'),
    icon('icon-gift', 128, 2, 'Cadeau (calendrier, récompenses)'),
    icon('icon-trophy', 128, 3, 'Succès / quêtes'),
    icon('icon-group', 128, 3, 'Groupe'),
    icon('icon-medal-1', 128, 2, 'Classement : 1re place'),
    icon('icon-medal-2', 128, 2, 'Classement : 2e place'),
    icon('icon-medal-3', 128, 2, 'Classement : 3e place'),
    // ── Noël ──
    { slug: 'noel-sleigh', kind: 'icon', w: 600, h: 300, priority: 1, use: 'Traîneau réparé (/noel traineau)', hint: 'PNG transparent 600×300, vu de profil, couleurs chaudes.' },
    { slug: 'noel-sleigh-broken', kind: 'icon', w: 600, h: 300, priority: 2, use: 'Traîneau cassé (affiché tant que < 24 étoiles)', hint: 'Même cadrage que noel-sleigh pour un fondu propre.' },
    { slug: 'noel-snow', kind: 'overlay', w: 1000, h: 520, priority: 3, use: 'Neige superposée aux canvas de Noël', hint: 'PNG transparent, flocons blancs semi-transparents ; sera étiré à la taille du canvas.' },
    ...NOEL_ACH.map(([slug, label]) => icon(slug, 128, 3, `Succès de Noël « ${label} »`)),
    // ── Raretés de quête ──
    ...RARITIES.map((r) => icon(`rarity-${r}`, 64, 3, `Pastille de rareté « ${r} » (menu Quêtes)`)),
    // ── Polices ──
    { slug: 'font-title', kind: 'font', priority: 2, use: 'Titres de tous les canvas (famille « BLZTitle »)', hint: 'TTF / OTF libre de droits. Si absente : Poppins Bold.' },
    { slug: 'font-text', kind: 'font', priority: 3, use: 'Texte courant (famille « BLZText »)', hint: 'Optionnel ; remplace Poppins Regular.' },
    { slug: 'font-emoji', kind: 'font', priority: 3, use: 'Emojis dans les canvas (famille « BLZEmoji »)', hint: 'Ex. Noto Color Emoji (CBDT). Optionnel.' },
];

export const ASSET_SLUGS = new Set(ASSETS.map((a) => a.slug));
export const spec = (slug: string): AssetSpec | undefined => ASSETS.find((a) => a.slug === slug);

/** Anciens noms de fichiers déjà présents dans le dépôt, reconnus automatiquement. */
const LEGACY_FILES: Record<string, string[]> = { 'bg-profile': ['../blz_bg.png'] };
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const FONT_EXT = ['.ttf', '.otf'];

export function assetFile(slug: string): string | null {
    const s = spec(slug);
    const dir = s?.kind === 'font' ? FONTS : IMAGES;
    for (const ext of s?.kind === 'font' ? FONT_EXT : IMAGE_EXT) {
        const p = path.join(dir, slug + ext);
        if (fs.existsSync(p)) return p;
    }
    for (const legacy of LEGACY_FILES[slug] ?? []) {
        const p = path.join(IMAGES, legacy);
        if (fs.existsSync(p)) return p;
    }
    return null;
}

const cache = new Map<string, Image | null>();

/** Charge une image par slug (mise en cache). Renvoie null si le fichier n'existe pas ou est illisible. */
export async function loadAsset(slug: string): Promise<Image | null> {
    if (cache.has(slug)) return cache.get(slug) ?? null;
    const file = assetFile(slug);
    let img: Image | null = null;
    if (file) {
        try { img = await loadImage(file); } catch { img = null; }
    }
    cache.set(slug, img);
    return img;
}

export const clearAssetCache = (): void => cache.clear();
export const rankSlug = (rankKey: string): string => `rank-${rankKey}`;