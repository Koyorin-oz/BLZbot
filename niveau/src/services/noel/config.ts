// DESTINATION: niveau/src/services/noel/config.ts
export const NOEL_DAYS = 24;

// ───────────────── Quêtes communes (une par jour, tout le serveur) ─────────────────
export type CommonMetric =
    | 'messages'            // messages envoyés dans le serveur
    | 'calendar_opens'      // personnes différentes ayant ouvert le calendrier
    | 'voice_session_min'   // plus longue occupation continue d'une vocale (minutes)
    | 'general_voice_only'  // minutes consécutives où le général ne contient QUE des messages vocaux
    | 'general_writers'     // personnes différentes ayant écrit dans le général
    | 'voice_max_people'    // personnes réunies dans une seule vocale
    | 'general_hours'       // heures (0-23) avec au moins 1 message dans le général
    | 'levels_gained'       // niveaux gagnés par le serveur
    | 'voice_covered_min'   // minutes avec au moins 1 personne en vocal
    | 'general_voice_msgs'  // (limite) messages vocaux dans le général
    | 'general_react_pct'   // (fin de journée) % de messages du général avec réaction
    | 'general_gifs';       // (limite) gifs dans le général

export interface CommonQuestDef {
    day: number;
    title: string;
    metric: CommonMetric;
    goal: number;
    /** 'reach' : réussi dès que goal est atteint. 'limit' : réussi si la valeur reste < goal à la fin de la journée. 'final' : évalué à la fin de journée. */
    mode: 'reach' | 'limit' | 'final';
    unit: string;
}

const m = (day: number, title: string, metric: CommonMetric, goal: number, unit: string, mode: CommonQuestDef['mode'] = 'reach'): CommonQuestDef =>
    ({ day, title, metric, goal, mode, unit });

export const COMMON_QUESTS: CommonQuestDef[] = [
    m(1, 'Envoyer 500 messages dans le serveur', 'messages', 500, 'messages'),
    m(2, '100 personnes doivent ouvrir leur calendrier du jour', 'calendar_opens', 100, 'personnes'),
    m(3, 'Garder une vocale de plus de 4h d’affilée', 'voice_session_min', 4 * 60 + 1, 'min'),
    m(4, 'Le général ne doit contenir que des messages vocaux pendant au moins 30 minutes', 'general_voice_only', 30, 'min'),
    m(5, '100 personnes différentes doivent écrire au moins un message dans le général', 'general_writers', 100, 'personnes'),
    m(6, 'Envoyer 700 messages dans le serveur', 'messages', 700, 'messages'),
    m(7, 'Réunir 10 personnes dans une seule vocale', 'voice_max_people', 10, 'personnes'),
    m(8, 'Au moins un message par heure dans le général pendant TOUTE la journée (00h–23h)', 'general_hours', 24, 'heures'),
    m(9, 'Envoyer 1 000 messages dans le serveur', 'messages', 1000, 'messages'),
    m(10, 'Garder une vocale plus de 6h d’affilée', 'voice_session_min', 6 * 60 + 1, 'min'),
    m(11, 'Gagner 100 niveaux réunis', 'levels_gained', 100, 'niveaux'),
    m(12, 'Au moins une personne en vocal pendant au moins 14h', 'voice_covered_min', 14 * 60, 'min'),
    m(13, 'Envoyer 1 200 messages dans le serveur', 'messages', 1200, 'messages'),
    m(14, 'Le général doit avoir moins de 5 messages vocaux sur toute la journée', 'general_voice_msgs', 5, 'messages vocaux', 'limit'),
    m(15, 'Réunir 20 personnes dans une seule vocale', 'voice_max_people', 20, 'personnes'),
    m(16, 'Au moins 30 % des messages du général de la journée doivent avoir une réaction', 'general_react_pct', 30, '%', 'final'),
    m(17, 'Envoyer 1 500 messages dans le serveur', 'messages', 1500, 'messages'),
    m(18, 'Gagner 150 niveaux réunis', 'levels_gained', 150, 'niveaux'),
    m(19, 'Le général doit avoir moins de 30 gifs sur toute la journée', 'general_gifs', 30, 'gifs', 'limit'),
    m(20, 'Envoyer 2 000 messages dans le serveur', 'messages', 2000, 'messages'),
    m(21, 'Garder une vocale plus de 10h d’affilée', 'voice_session_min', 10 * 60 + 1, 'min'),
    m(22, 'Au moins une personne en vocal pendant au moins 20h', 'voice_covered_min', 20 * 60, 'min'),
    m(23, 'Réunir 30 personnes dans une seule vocale', 'voice_max_people', 30, 'personnes'),
    m(24, 'Envoyer 2 500 messages dans le serveur', 'messages', 2500, 'messages'),
];

/** En mode « final » (réactions), on exige un minimum de messages pour éviter un 100 % trivial. */
export const REACT_MIN_MESSAGES = 10;

// ───────────────── Quêtes individuelles ─────────────────
export type IndividualKind = 'voice30' | 'msg50' | 'minigame' | 'voicemsg3' | 'levelup' | 'image';

export interface IndividualQuestDef {
    key: IndividualKind;
    title: string;
    goal: number;
    starss: number;
    redStars: number;
}

export const INDIVIDUAL_QUESTS: IndividualQuestDef[] = [
    { key: 'voice30', title: 'Rester 30 minutes dans une vocale', goal: 30, starss: 5_000, redStars: 1 },
    { key: 'msg50', title: 'Envoyer 50 messages', goal: 50, starss: 5_000, redStars: 1 },
    { key: 'minigame', title: 'Gagner une partie de mini-jeu contre quelqu’un', goal: 1, starss: 5_000, redStars: 1 },
    { key: 'voicemsg3', title: 'Envoyer 3 messages vocaux (10 secondes minimum)', goal: 3, starss: 5_000, redStars: 1 },
    { key: 'levelup', title: 'Gagner un niveau', goal: 1, starss: 5_000, redStars: 1 },
    { key: 'image', title: 'Envoyer une image dans médias', goal: 1, starss: 5_000, redStars: 1 },
];
export const INDIVIDUAL_BY_KEY = new Map(INDIVIDUAL_QUESTS.map((x) => [x.key, x]));
export const INDIVIDUAL_SLOTS = 3;

// ───────────────── Calendrier de l'Avent ─────────────────
export type CalendarReward =
    | { kind: 'red'; n: number }
    | { kind: 'starss'; n: number }
    | { kind: 'xp'; n: number }
    | { kind: 'tp'; n: number }
    | { kind: 'boost'; what: 'xp' | 'starss' };

const red = (n: number): CalendarReward => ({ kind: 'red', n });
const st = (n: number): CalendarReward => ({ kind: 'starss', n });
const xp = (n: number): CalendarReward => ({ kind: 'xp', n });
const tp = (n: number): CalendarReward => ({ kind: 'tp', n });
const bx = (what: 'xp' | 'starss'): CalendarReward => ({ kind: 'boost', what });

export const CALENDAR: CalendarReward[] = [
    red(1), st(10_000), bx('xp'), red(2), st(10_000), xp(500), tp(500), red(3),
    st(10_000), bx('starss'), xp(1000), red(4), st(10_000), tp(500), bx('xp'), tp(1000),
    red(5), st(10_000), xp(1000), xp(2000), bx('starss'), st(10_000), xp(3000), red(5),
];

export function describeReward(r: CalendarReward): string {
    switch (r.kind) {
        case 'red': return `${r.n} étoile${r.n > 1 ? 's' : ''} rouge${r.n > 1 ? 's' : ''} 🔴`;
        case 'starss': return `${r.n.toLocaleString('fr-FR')} starss`;
        case 'xp': return `${r.n.toLocaleString('fr-FR')} XP`;
        case 'tp': return `${r.n.toLocaleString('fr-FR')} TP`;
        case 'boost': return `Boost X2 ${r.what === 'xp' ? 'XP' : 'starss'} 1h`;
    }
}

// ───────────────── Butin des étoiles rouges ─────────────────
export type Loot =
    | { kind: 'starss'; n: number }
    | { kind: 'xp'; n: number }
    | { kind: 'tp'; n: number }
    | { kind: 'role'; which: 'star' | 'king' };

/** Poids en % — total = 100. */
export const LOOT_TABLE: Array<{ weight: number; loot: Loot }> = [
    { weight: 50, loot: { kind: 'starss', n: 2_000 } },
    { weight: 25, loot: { kind: 'xp', n: 500 } },
    { weight: 12.5, loot: { kind: 'tp', n: 500 } },
    { weight: 7, loot: { kind: 'role', which: 'star' } },
    { weight: 4, loot: { kind: 'starss', n: 10_000 } },
    { weight: 1.2, loot: { kind: 'xp', n: 10_000 } },
    { weight: 0.3, loot: { kind: 'role', which: 'king' } },
];

export function rollLoot(rng: () => number = Math.random): Loot {
    let r = rng() * LOOT_TABLE.reduce((s, e) => s + e.weight, 0);
    for (const e of LOOT_TABLE) {
        r -= e.weight;
        if (r < 0) return e.loot;
    }
    return LOOT_TABLE[0].loot;
}

/** Étoiles rouges finalement reçues = farmées × (étoiles jaunes / 24), arrondi. */
export function finalRedStars(farmed: number, yellow: number): number {
    return Math.round((farmed * yellow) / NOEL_DAYS);
}
