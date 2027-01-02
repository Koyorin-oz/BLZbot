// DESTINATION: niveau/src/services/quests/definitions.ts
export type Rarity = 'commune' | 'rare' | 'epique' | 'legendaire' | 'mythique' | 'star';
export const RARITIES: Rarity[] = ['commune', 'rare', 'epique', 'legendaire', 'mythique', 'star'];

export const RARITY_META: Record<Rarity, { label: string; color: string; emoji: string }> = {
    commune: { label: 'Commune', color: '#9CA3AF', emoji: '⚪' },
    rare: { label: 'Rare', color: '#3B82F6', emoji: '🔵' },
    epique: { label: 'Épique', color: '#A855F7', emoji: '🟣' },
    legendaire: { label: 'Légendaire', color: '#F59E0B', emoji: '🟠' },
    mythique: { label: 'Mythique', color: '#EF4444', emoji: '🔴' },
    star: { label: 'Star', color: '#FACC15', emoji: '⭐' },
};

export type QuestKind =
    | 'say'            // envoyer un mot précis
    | 'messages'       // N messages
    | 'messages24h'    // N messages en moins de 24h
    | 'reply_rank'     // répondre à un membre de rang >= params.rank
    | 'reach_level'    // atteindre le niveau N
    | 'level_up'       // gagner N niveaux
    | 'images'         // N images dans médias
    | 'reactions'      // réagir à N messages différents
    | 'minigame'       // gagner N parties
    | 'voice_total'    // N minutes de vocal cumulées
    | 'voice_session'; // N minutes de vocal d'affilée

export interface QuestDef {
    key: string;
    rarity: Rarity;
    title: string;
    kind: QuestKind;
    goal: number;
    params?: { word?: string; rank?: string };
    reward: { starss?: number; xp?: number };
}

const q = (
    key: string, rarity: Rarity, title: string, kind: QuestKind, goal: number,
    reward: QuestDef['reward'], params?: QuestDef['params'],
): QuestDef => ({ key, rarity, title, kind, goal, reward, params });

const H = 60;

export const QUESTS: QuestDef[] = [
    // ── Communes ──
    q('c_salut', 'commune', 'Envoyer « salut » dans le serveur pour dire bonjour', 'say', 1, { starss: 5_000 }, { word: 'salut' }),
    q('c_aurevoir', 'commune', 'Envoyer « aurevoir » dans le serveur pour dire au revoir', 'say', 1, { starss: 5_000 }, { word: 'aurevoir' }),
    q('c_msg100', 'commune', 'Envoyer 100 messages', 'messages', 100, { starss: 10_000 }),
    q('c_reply_or', 'commune', 'Répondre à un membre de rang Or ou plus', 'reply_rank', 1, { xp: 1_000 }, { rank: 'or' }),
    q('c_lvl5', 'commune', 'Atteindre le niveau 5', 'reach_level', 5, { starss: 15_000 }),
    q('c_levelup', 'commune', 'Gagner un niveau', 'level_up', 1, { starss: 10_000 }),
    q('c_img5', 'commune', 'Envoyer 5 images dans médias', 'images', 5, { starss: 5_000 }),
    q('c_react5', 'commune', 'Mettre une réaction sur 5 messages différents', 'reactions', 5, { xp: 1_000 }),
    q('c_mini1', 'commune', 'Gagner une partie de mini-jeu', 'minigame', 1, { starss: 10_000 }),
    // ── Rares ──
    q('r_msg500', 'rare', 'Envoyer 500 messages', 'messages', 500, { xp: 3_000 }),
    q('r_voc12', 'rare', 'Faire 12h de vocal', 'voice_total', 12 * H, { xp: 3_000 }),
    q('r_mini10', 'rare', 'Gagner 10 parties de mini-jeu', 'minigame', 10, { starss: 20_000 }),
    q('r_msg200_24h', 'rare', 'Envoyer 200 messages en moins de 24h', 'messages24h', 200, { xp: 3_000 }),
    q('r_img25', 'rare', 'Envoyer 25 images dans médias', 'images', 25, { starss: 30_000 }),
    q('r_reply_ame', 'rare', 'Répondre à quelqu’un de rang Améthyste ou plus', 'reply_rank', 1, { xp: 2_000 }, { rank: 'amethyste' }),
    q('r_sess2', 'rare', 'Rester 2h d’affilée dans une vocale', 'voice_session', 2 * H, { starss: 25_000 }),
    q('r_react25', 'rare', 'Mettre une réaction sur 25 messages différents', 'reactions', 25, { starss: 25_000 }),
    // ── Épiques ──
    q('e_msg2000', 'epique', 'Envoyer 2 000 messages', 'messages', 2_000, { xp: 5_000 }),
    q('e_voc24', 'epique', 'Faire 24h de vocal', 'voice_total', 24 * H, { xp: 5_000 }),
    q('e_mini25', 'epique', 'Gagner 25 parties de mini-jeu', 'minigame', 25, { starss: 150_000 }),
    q('e_msg400_24h', 'epique', 'Envoyer 400 messages en moins de 24h', 'messages24h', 400, { starss: 150_000 }),
    q('e_img50', 'epique', 'Envoyer 50 images dans médias', 'images', 50, { xp: 5_000 }),
    q('e_reply_myth', 'epique', 'Répondre à quelqu’un de rang Mythique ou plus', 'reply_rank', 1, { starss: 100_000 }, { rank: 'mythique' }),
    q('e_sess4', 'epique', 'Rester 4h d’affilée dans une vocale', 'voice_session', 4 * H, { xp: 5_000 }),
    q('e_react50', 'epique', 'Mettre une réaction sur 50 messages différents', 'reactions', 50, { starss: 100_000 }),
    // ── Légendaires ──
    q('l_msg5000', 'legendaire', 'Envoyer 5 000 messages', 'messages', 5_000, { xp: 10_000 }),
    q('l_voc48', 'legendaire', 'Faire 48h de vocal', 'voice_total', 48 * H, { starss: 300_000 }),
    q('l_mini50', 'legendaire', 'Gagner 50 parties de mini-jeu', 'minigame', 50, { starss: 300_000 }),
    q('l_msg600_24h', 'legendaire', 'Envoyer 600 messages en moins de 24h', 'messages24h', 600, { starss: 300_000 }),
    q('l_img100', 'legendaire', 'Envoyer 100 images dans médias', 'images', 100, { xp: 5_000 }),
    q('l_reply_goat', 'legendaire', 'Répondre à quelqu’un de rang GOAT ou plus', 'reply_rank', 1, { starss: 300_000 }, { rank: 'goat' }),
    q('l_sess8', 'legendaire', 'Rester 8h d’affilée dans une vocale', 'voice_session', 8 * H, { xp: 10_000 }),
    q('l_react100', 'legendaire', 'Mettre une réaction sur 100 messages différents', 'reactions', 100, { starss: 300_000 }),
    // ── Mythiques ──
    q('m_msg10000', 'mythique', 'Envoyer 10 000 messages', 'messages', 10_000, { xp: 20_000 }),
    q('m_voc100', 'mythique', 'Faire 100h de vocal', 'voice_total', 100 * H, { xp: 20_000 }),
    q('m_mini100', 'mythique', 'Gagner 100 parties de mini-jeu', 'minigame', 100, { starss: 500_000 }),
    q('m_msg800_24h', 'mythique', 'Envoyer 800 messages en moins de 24h', 'messages24h', 800, { xp: 10_000 }),
    q('m_img200', 'mythique', 'Envoyer 200 images dans médias', 'images', 200, { starss: 1_000_000 }),
    q('m_reply_goat', 'mythique', 'Répondre à quelqu’un de rang GOAT ou plus', 'reply_rank', 1, { xp: 10_000 }, { rank: 'goat' }),
    q('m_sess12', 'mythique', 'Rester 12h d’affilée dans une vocale', 'voice_session', 12 * H, { starss: 1_000_000 }),
    // ── Star ──
    q('s_msg25000', 'star', 'Envoyer 25 000 messages', 'messages', 25_000, { xp: 30_000 }),
    q('s_sess16', 'star', 'Rester 16h d’affilée dans une vocale', 'voice_session', 16 * H, { starss: 2_000_000 }),
    q('s_voc200', 'star', 'Faire 200h de vocal', 'voice_total', 200 * H, { xp: 30_000 }),
    q('s_msg1000_24h', 'star', 'Envoyer 1 000 messages en moins de 24h', 'messages24h', 1_000, { starss: 2_000_000 }),
];

export const QUEST_BY_KEY = new Map(QUESTS.map((x) => [x.key, x]));
export const QUESTS_BY_RARITY = (r: Rarity): QuestDef[] => QUESTS.filter((x) => x.rarity === r);
export const REROLL_PRICE = 50_000;

/** Montant réellement payé par une quête après l’augmentation des récompenses. */
export function getQuestStarssReward(def: QuestDef): number {
    const legacy = def.reward.starss;
    if (!legacy) return 0;
    return def.rarity === 'star' ? 3_000_000 : legacy * 2;
}

/** Montant payé avant l’augmentation, utilisé uniquement pour le rattrapage rétroactif. */
export function getLegacyQuestStarssReward(def: QuestDef): number {
    return def.reward.starss ?? 0;
}
