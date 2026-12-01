// DESTINATION: niveau/src/config/ranks.ts
/**
 * Rangs = paliers de niveaux. Tout est piloté par cette table :
 * - `segments` : [niveau début, niveau fin, XP requis PAR niveau]
 * - `exit`     : conditions pour passer au rang SUIVANT (starss payés + prérequis)
 */
export interface RankCondition {
    starss: number;
    messages?: number;
    voiceHours?: number;
    streakRecord?: number;
    /** % de quêtes totales terminées (0-100). */
    questsPct?: number;
    /** % de quêtes mythiques terminées (0-100). */
    mythicPct?: number;
    /** Niveau minimum du groupe dont le joueur est membre. */
    groupLevel?: number;
    /** Avoir terminé les 4 quêtes STAR. */
    starQuests?: boolean;
}

export interface RankDef {
    key: string;
    name: string;
    color: string;
    segments: Array<[number, number, number]>;
    /** ID Discord du rôle à attribuer ; null pour le rang initial sans rôle. */
    roleId?: string | null;
    exit?: RankCondition;
}

export const RANKS: RankDef[] = [
    { key: 'sans-rang', name: 'Sans rang', color: '#3A3A3A', roleId: null, segments: [[0, 4, 0]] },
    { key: 'bronze', name: 'Bronze', color: '#CD7F32', roleId: '1577452346441597010', segments: [[5, 10, 75]], exit: { starss: 10_000 } },
    { key: 'argent', name: 'Argent', color: '#C0C0C0', roleId: '1515114241735000257', segments: [[11, 15, 100], [16, 20, 150]], exit: { starss: 25_000 } },
    { key: 'or', name: 'Or', color: '#FFD700', roleId: '1515114240267124791', segments: [[21, 25, 200], [26, 30, 250]], exit: { starss: 50_000, messages: 300 } },
    { key: 'platine', name: 'Platine', color: '#7FE5D9', roleId: '1515488100053160096', segments: [[31, 40, 300], [41, 50, 400]], exit: { starss: 100_000, voiceHours: 1 } },
    { key: 'diamant', name: 'Diamant', color: '#4FC3F7', roleId: '1515114237318660096', segments: [[51, 60, 500], [61, 75, 750]], exit: { starss: 250_000, streakRecord: 3 } },
    { key: 'emeraude', name: 'Émeraude', color: '#2ECC71', roleId: '1515119459293986920', segments: [[76, 85, 1000], [86, 100, 1500]], exit: { starss: 500_000, messages: 1000, voiceHours: 6 } },
    { key: 'rubis', name: 'Rubis', color: '#E0245E', roleId: '1515119397566546096', segments: [[101, 125, 2000], [126, 150, 2500]], exit: { starss: 1_000_000, questsPct: 40, groupLevel: 20 } },
    { key: 'amethyste', name: 'Améthyste', color: '#9B59B6', roleId: '1523676252580347997', segments: [[151, 175, 3000], [176, 200, 3500]], exit: { starss: 2_000_000, mythicPct: 30, questsPct: 50, messages: 3000 } },
    { key: 'titane', name: 'Titane', color: '#8E9AAF', roleId: '1523676253561946113', segments: [[201, 225, 4000], [226, 250, 4500]], exit: { starss: 3_000_000, groupLevel: 30, messages: 5000, voiceHours: 24, questsPct: 60, streakRecord: 10 } },
    { key: 'legendaire', name: 'Légendaire', color: '#FF9F1C', roleId: '1515119395939156139', segments: [[251, 275, 5000], [276, 300, 6000]], exit: { starss: 4_000_000, questsPct: 70, voiceHours: 48 } },
    { key: 'mythique', name: 'Mythique', color: '#FF4D6D', roleId: '1515119395121135756', segments: [[301, 325, 7000], [326, 350, 8000]], exit: { starss: 5_000_000, groupLevel: 40, questsPct: 75, messages: 10_000 } },
    { key: 'master', name: 'Master', color: '#B517FF', roleId: '1515119394420686898', segments: [[351, 375, 9000], [376, 400, 10_000]], exit: { starss: 7_500_000, questsPct: 80, voiceHours: 72, messages: 15_000 } },
    { key: 'goat', name: 'GOAT', color: '#F5C542', roleId: '1515119389018558464', segments: [[401, 450, 12_000], [451, 500, 15_000]], exit: { starss: 10_000_000, groupLevel: 50, questsPct: 85, starQuests: true, messages: 25_000, voiceHours: 100, streakRecord: 30 } },
    { key: 'star', name: 'STAR', color: '#FFFFFF', roleId: '1515119392118013972', segments: [[501, Number.POSITIVE_INFINITY, 30_000]] },
];

/** Niveaux 1 à 5 : 10, 20, 30, 40, 50 XP (cas particulier du palier Bronze). */
const BRONZE_EARLY = [10, 20, 30, 40, 50];

export function rankMinLevel(rankIndex: number): number {
    return RANKS[rankIndex].segments[0][0];
}

export function rankMaxLevel(rankIndex: number): number {
    const segs = RANKS[rankIndex].segments;
    return segs[segs.length - 1][1];
}

export function isLastRank(rankIndex: number): boolean {
    return rankIndex >= RANKS.length - 1;
}

/** XP à gagner pour passer du niveau (level-1) au niveau `level`. */
export function xpCostOfLevel(level: number): number {
    if (level < 1) return 0;
    if (level <= 5) return BRONZE_EARLY[level - 1];
    for (const rank of RANKS) {
        for (const [from, to, cost] of rank.segments) {
            if (level >= from && level <= to) return cost;
        }
    }
    return RANKS[RANKS.length - 1].segments[0][2];
}

export function rankIndexForLevel(level: number): number {
    const lvl = Math.max(0, level);
    if (lvl < 5) return 0;
    for (let i = 0; i < RANKS.length; i++) {
        if (lvl <= rankMaxLevel(i)) return i;
    }
    return RANKS.length - 1;
}

/** XP cumulée nécessaire pour atteindre un niveau depuis 0. */
export function totalXpToReach(level: number): number {
    let total = 0;
    for (let l = 1; l <= level; l++) total += xpCostOfLevel(l);
    return total;
}

export function rankName(index: number): string {
    return RANKS[Math.max(0, Math.min(index, RANKS.length - 1))].name;
}
