import { RANKS } from '../../config/ranks';
import { INDIVIDUAL_QUESTS } from '../noel/config';
import { QUESTS, RARITIES, RARITY_META, type Rarity } from '../quests/definitions';

export type CardRarity = Exclude<Rarity, 'star'> | 'speciale';

export type CardRequirement =
    | { kind: 'messages' | 'voiceMinutes' | 'images' | 'gifs' | 'reactions' | 'xp' | 'starss'; threshold: number }
    | { kind: 'quest'; questKey: string }
    | { kind: 'questRarity'; rarity: Rarity }
    | { kind: 'rank'; rankIndex: number }
    | { kind: 'role'; roleId: string }
    | { kind: 'account'; userId: string }
    | { kind: 'directReply'; userId: string }
    | { kind: 'staffReply'; roleId: string }
    | { kind: 'noel'; questKey: string };

export interface CardDefinition {
    key: string;
    title: string;
    description: string;
    rarity: CardRarity;
    icon: string;
    requirement: CardRequirement;
}

const card = (
    key: string,
    title: string,
    description: string,
    rarity: CardRarity,
    icon: string,
    requirement: CardRequirement,
): CardDefinition => ({ key, title, description, rarity, icon, requirement });

const questRarityForCard: Record<Rarity, CardRarity> = {
    commune: 'commune',
    rare: 'rare',
    epique: 'epique',
    legendaire: 'legendaire',
    mythique: 'mythique',
    star: 'speciale',
};

const progressCards = (
    metric: Extract<CardRequirement, { threshold: number }>['kind'],
    entries: Array<[number, string, string]>,
): CardDefinition[] => {
    const rarities: CardRarity[] = ['commune', 'rare', 'epique', 'legendaire', 'mythique'];
    return entries.map(([threshold, title, description], i) =>
        card(`${metric}:${threshold}`, title, description, rarities[i], metric, { kind: metric, threshold }),
    );
};

const roleCards = [
    ['fondateur', 'Fondateur', '1454509448855818311', '♛'],
    ['administrateur', 'Administrateur', '1452608223634001940', '◆'],
    ['developpeur', 'Développeur', '1335390733003259964', '⌘'],
    ['superviseur', 'Superviseur', '1452608118998433864', '◈'],
    ['equipe', 'Équipe', '1172237685763608579', '✚'],
    ['ancien-staff', 'Ancien staff', '1459188175762358476', '◇'],
    ['ancien-haut-staff', 'Ancien haut-staff', '1460864188531343503', '❖'],
    ['booster', 'Booster', '1170361439345704962', '⚡'],
    ['youtubeur', 'YouTubeur', '1323277251684339726', '▶'],
] as const;

const namedAccountCards = [
    ['blzstarss', 'BLZstarss', '845654783264030721', '✦'],
    ['koyorin', 'Koyorin', '1278372257483456603', '✧'],
] as const;

const questIcon = (kind: typeof QUESTS[number]['kind']): string => {
    switch (kind) {
        case 'say':
        case 'messages':
        case 'messages24h': return 'messages';
        case 'voice_total':
        case 'voice_session': return 'voiceMinutes';
        case 'images': return 'images';
        case 'reactions': return 'reactions';
        case 'minigame': return 'minigame';
        case 'reply_rank': return 'reply';
        case 'reach_level':
        case 'level_up': return 'xp';
    }
};

const noelIcon: Record<(typeof INDIVIDUAL_QUESTS)[number]['key'], string> = {
    voice30: 'voiceMinutes',
    msg50: 'messages',
    minigame: 'minigame',
    voicemsg3: 'voiceMinutes',
    levelup: 'xp',
    image: 'images',
};

const staffReplyCards = [
    ['fondateur', 'Fondateur', '1454509448855818311', 'speciale', '♛'],
    ['administrateur', 'Administrateur', '1452608223634001940', 'legendaire', '◆'],
    ['developpeur', 'Développeur', '1335390733003259964', 'mythique', '⌘'],
    ['superviseur', 'Superviseur', '1452608118998433864', 'epique', '◈'],
    ['equipe', 'Équipe', '1172237685763608579', 'rare', '✚'],
    ['ancien-staff', 'Ancien staff', '1459188175762358476', 'rare', '◇'],
    ['ancien-haut-staff', 'Ancien haut-staff', '1460864188531343503', 'epique', '❖'],
] as const satisfies ReadonlyArray<readonly [string, string, string, CardRarity, string]>;

const rankCardRarity = (key: string): CardRarity => {
    if (['bronze', 'argent'].includes(key)) return 'commune';
    if (['or', 'platine'].includes(key)) return 'rare';
    if (['diamant', 'emeraude'].includes(key)) return 'epique';
    if (['rubis', 'amethyste'].includes(key)) return 'legendaire';
    if (['titane', 'legendaire'].includes(key)) return 'mythique';
    return 'speciale';
};

export const CARD_CATALOG: CardDefinition[] = [
    ...RARITIES.map((rarity) => card(
        `quest:${rarity}`,
        `Quêtes ${RARITY_META[rarity].label.toLowerCase()} terminées`,
        `Terminer toutes les quêtes de rareté ${RARITY_META[rarity].label.toLowerCase()}.`,
        questRarityForCard[rarity],
        `rarity-${rarity}`,
        { kind: 'questRarity', rarity },
    )),
    ...QUESTS.map((quest) => card(
        `quest-task:${quest.key}`,
        quest.title,
        `Terminer la quête « ${quest.title} ».`,
        quest.rarity === 'star' ? 'speciale' : quest.rarity,
        questIcon(quest.kind),
        { kind: 'quest', questKey: quest.key },
    )),
    ...progressCards('messages', [
        [100, 'Petit bavard', 'Envoyer 100 messages.'],
        [1_000, 'Parleur expérimenté', 'Envoyer 1 000 messages.'],
        [5_000, 'Grand parleur', 'Envoyer 5 000 messages.'],
        [10_000, 'Voix du serveur', 'Envoyer 10 000 messages.'],
        [25_000, 'Légende des salons', 'Envoyer 25 000 messages.'],
    ]),
    ...progressCards('voiceMinutes', [
        [60, 'Premiers échanges', 'Passer 1 heure en vocal admissible.'],
        [600, 'Habitué du vocal', 'Passer 10 heures en vocal admissible.'],
        [3_000, 'Voix familière', 'Passer 50 heures en vocal admissible.'],
        [6_000, 'Compagnon vocal', 'Passer 100 heures en vocal admissible.'],
        [15_000, 'Légende du vocal', 'Passer 250 heures en vocal admissible.'],
    ]),
    ...progressCards('images', [
        [10, 'Œil créatif', 'Partager 10 images.'],
        [50, 'Galerie vivante', 'Partager 50 images.'],
        [200, 'Collectionneur visuel', 'Partager 200 images.'],
        [500, 'Curateur du serveur', 'Partager 500 images.'],
        [1_000, 'Maître de la galerie', 'Partager 1 000 images.'],
    ]),
    ...progressCards('gifs', [
        [1, 'Réaction animée', 'Partager un premier GIF.'],
        [10, 'Roi des GIF', 'Partager 10 GIF.'],
        [50, 'Boucle infinie', 'Partager 50 GIF.'],
        [100, 'Cinémathèque', 'Partager 100 GIF.'],
        [250, 'Maître de l’animation', 'Partager 250 GIF.'],
    ]),
    ...progressCards('reactions', [
        [10, 'Premier réflexe', 'Réagir à 10 messages différents.'],
        [50, 'Main expressive', 'Réagir à 50 messages différents.'],
        [100, 'Réactif', 'Réagir à 100 messages différents.'],
        [500, 'Roi des réactions', 'Réagir à 500 messages différents.'],
        [1_000, 'Maître des réactions', 'Réagir à 1 000 messages différents.'],
    ]),
    ...progressCards('xp', [
        [1_000, 'Étincelle', 'Atteindre 1 000 XP de progression cumulée.'],
        [10_000, 'Élan grandissant', 'Atteindre 10 000 XP de progression cumulée.'],
        [50_000, 'Force ascendante', 'Atteindre 50 000 XP de progression cumulée.'],
        [250_000, 'Puissance remarquable', 'Atteindre 250 000 XP de progression cumulée.'],
        [1_000_000, 'Ascension légendaire', 'Atteindre 1 000 000 XP de progression cumulée.'],
    ]),
    ...progressCards('starss', [
        [10_000, 'Petite réserve', 'Garder 10 000 starss dans ton portefeuille.'],
        [100_000, 'Épargne solide', 'Garder 100 000 starss dans ton portefeuille.'],
        [500_000, 'Fortune naissante', 'Garder 500 000 starss dans ton portefeuille.'],
        [2_000_000, 'Trésor du serveur', 'Garder 2 000 000 starss dans ton portefeuille.'],
        [10_000_000, 'Fortune impériale', 'Garder 10 000 000 starss dans ton portefeuille.'],
    ]),
    ...RANKS.slice(1).map((rank, offset) => card(
        `rank:${rank.key}`,
        `Rang ${rank.name}`,
        `Atteindre le rang ${rank.name}.`,
        rankCardRarity(rank.key),
        `rank-${rank.key}`,
        { kind: 'rank', rankIndex: offset + 1 },
    )),
    ...roleCards.map(([key, title, roleId, icon]) => card(
        `role:${key}`,
        title,
        `Posséder le rôle ${title}.`,
        'speciale',
        icon,
        { kind: 'role', roleId },
    )),
    ...namedAccountCards.map(([key, title, userId, icon]) => card(
        `role:${key}`,
        title,
        `Être le compte ${title}.`,
        'speciale',
        icon,
        { kind: 'account', userId },
    )),
    ...staffReplyCards.map(([key, title, roleId, rarity, icon]) => card(
        `reply:${key}`,
        `${title} t’a répondu`,
        `Recevoir une réponse directe d’une personne ayant le rôle ${title}.`,
        rarity,
        icon,
        { kind: 'staffReply', roleId },
    )),
    ...namedAccountCards.map(([key, title, userId, icon]) => card(
        `reply-user:${key}`,
        `${title} t’a répondu`,
        `Recevoir une réponse directe de ${title}.`,
        'speciale',
        icon,
        { kind: 'directReply', userId },
    )),
    ...INDIVIDUAL_QUESTS.map((quest) => card(
        `noel:${quest.key}`,
        `🎄 ${quest.title}`,
        `Réussir le défi de Noël « ${quest.title} ».`,
        'rare',
        noelIcon[quest.key],
        { kind: 'noel', questKey: quest.key },
    )),
];

export const CARD_BY_KEY = new Map(CARD_CATALOG.map((entry) => [entry.key, entry]));

export const CARD_RARITY_ORDER: CardRarity[] = ['speciale', 'legendaire', 'mythique', 'epique', 'rare', 'commune'];

const rarityIndex = new Map(CARD_RARITY_ORDER.map((rarity, index) => [rarity, index]));

export function sortCards(cards: CardDefinition[]): CardDefinition[] {
    return [...cards].sort((a, b) =>
        (rarityIndex.get(a.rarity)! - rarityIndex.get(b.rarity)!)
        || a.title.localeCompare(b.title, 'fr'),
    );
}

