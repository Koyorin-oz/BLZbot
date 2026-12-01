// DESTINATION: niveau/src/services/progression.ts
import { RANKS, RankCondition, isLastRank, rankMaxLevel, xpCostOfLevel } from '../config/ranks';
import { bus } from './bus';
import { groupBonusOf, groupLevelOfUser } from './groups';
import { getUser, setColumns, UserRow } from './users';
import { spendStarss } from './economy';

export type XpSource = 'activity' | 'reward';

export interface XpResult {
    gained: number;       // niveaux gagnés
    blocked: boolean;     // bloqué au palier
    stored: number;       // XP mise de côté (récompenses)
    dropped: number;      // XP d'activité perdue car bloqué
}

/** Un joueur est bloqué quand il a atteint le dernier niveau de son rang (sauf STAR). */
export function isBlocked(user: Pick<UserRow, 'level' | 'rank_index'>): boolean {
    return user.rank_index > 0 && !isLastRank(user.rank_index) && user.level >= rankMaxLevel(user.rank_index);
}

/**
 * Ajoute de l'XP.
 * - `activity` (messages/vocal) : perdue si le joueur est bloqué au palier.
 * - `reward` (quêtes, events) : mise en attente (pending_xp) et créditée après le passage de palier.
 */
export function grantXp(userId: string, amount: number, source: XpSource): XpResult {
    const res: XpResult = { gained: 0, blocked: false, stored: 0, dropped: 0 };
    const add = Math.floor(amount);
    if (add <= 0) return res;
    const user = getUser(userId);
    let { level, xp, pending_xp: pending } = user;
    let rankIndex = user.rank_index;
    let remaining = add;

    if (isBlocked(user)) {
        res.blocked = true;
        if (source === 'reward') { pending += remaining; res.stored = remaining; } else res.dropped = remaining;
        setColumns(userId, { pending_xp: pending });
        return res;
    }

    while (remaining > 0) {
        const cost = xpCostOfLevel(level + 1);
        const need = cost - xp;
        if (remaining < need) { xp += remaining; remaining = 0; break; }
        remaining -= need;
        level++;
        xp = 0;
        res.gained++;
        if (rankIndex === 0 && level >= 5) rankIndex = 1;
        if (rankIndex > 0 && !isLastRank(rankIndex) && level >= rankMaxLevel(rankIndex)) {
            // Palier atteint : barre pleine, on attend la promotion.
            xp = xpCostOfLevel(level + 1);
            res.blocked = true;
            if (remaining > 0) {
                if (source === 'reward') { pending += remaining; res.stored = remaining; } else res.dropped = remaining;
            }
            remaining = 0;
        }
    }

    setColumns(userId, { level, xp, pending_xp: pending, ...(rankIndex !== user.rank_index ? { rank_index: rankIndex } : {}) });
    if (rankIndex !== user.rank_index) bus.emitT('rankUp', { userId, rankIndex });
    if (res.gained > 0) bus.emitT('levelUp', { userId, gained: res.gained, level });
    return res;
}

export interface Multipliers { xp: number; starss: number; group: number }

/** Multiplicateurs appliqués aux gains d'ACTIVITÉ (messages / vocal). */
export function getMultipliers(userId: string): Multipliers {
    const u = getUser(userId);
    const now = Date.now();
    const group = 1 + groupBonusOf(userId);
    return {
        xp: (u.xp_boost_until > now ? 2 : 1) * group,
        starss: (u.starss_boost_until > now ? 2 : 1) * group,
        group,
    };
}

// ─────────────── Passage de rang ───────────────

export interface QuestStats { totalPct: number; mythicPct: number; starDone: number }

export interface ConditionLine { label: string; ok: boolean; current: string; required: string }

export function evaluateConditions(user: UserRow, cond: RankCondition, quests: QuestStats): ConditionLine[] {
    const n = (v: number) => Math.floor(v).toLocaleString('fr-FR');
    const lines: ConditionLine[] = [];
    lines.push({ label: 'Starss à payer', ok: user.starss >= cond.starss, current: n(user.starss), required: n(cond.starss) });
    if (cond.messages) lines.push({ label: 'Messages envoyés', ok: user.messages >= cond.messages, current: n(user.messages), required: n(cond.messages) });
    if (cond.voiceHours) {
        const h = user.voice_minutes / 60;
        lines.push({ label: 'Heures en vocal', ok: h >= cond.voiceHours, current: h.toFixed(1), required: String(cond.voiceHours) });
    }
    if (cond.streakRecord) lines.push({ label: 'Record de streak', ok: user.streak_record >= cond.streakRecord, current: `${user.streak_record} j`, required: `${cond.streakRecord} j` });
    if (cond.questsPct) lines.push({ label: 'Quêtes totales terminées', ok: quests.totalPct >= cond.questsPct, current: `${quests.totalPct.toFixed(0)} %`, required: `${cond.questsPct} %` });
    if (cond.mythicPct) lines.push({ label: 'Quêtes mythiques terminées', ok: quests.mythicPct >= cond.mythicPct, current: `${quests.mythicPct.toFixed(0)} %`, required: `${cond.mythicPct} %` });
    if (cond.groupLevel) {
        const g = groupLevelOfUser(user.id);
        lines.push({ label: 'Niveau du groupe', ok: g >= cond.groupLevel, current: String(g), required: String(cond.groupLevel) });
    }
    if (cond.starQuests) lines.push({ label: 'Quêtes STAR terminées', ok: quests.starDone >= 4, current: `${quests.starDone}/4`, required: '4/4' });
    return lines;
}

export type PromoteResult =
    | { ok: true; rankIndex: number; level: number; appliedPending: number; starssPaid: number }
    | { ok: false; reason: 'max' | 'not_at_cap' | 'conditions'; lines?: ConditionLine[] };

/** Passage au rang suivant : vérifie, paie et débloque (puis applique l'XP mise de côté). */
export function promote(userId: string, quests: QuestStats): PromoteResult {
    const user = getUser(userId);
    if (isLastRank(user.rank_index)) return { ok: false, reason: 'max' };
    if (!isBlocked(user)) return { ok: false, reason: 'not_at_cap' };
    const cond = RANKS[user.rank_index].exit!;
    const lines = evaluateConditions(user, cond, quests);
    if (lines.some((l) => !l.ok)) return { ok: false, reason: 'conditions', lines };
    if (!spendStarss(userId, cond.starss)) return { ok: false, reason: 'conditions', lines };

    const rankIndex = user.rank_index + 1;
    const level = user.level + 1;
    const pending = user.pending_xp;
    setColumns(userId, { rank_index: rankIndex, level, xp: 0, pending_xp: 0 });
    bus.emitT('rankUp', { userId, rankIndex });
    bus.emitT('levelUp', { userId, gained: 1, level });
    if (pending > 0) grantXp(userId, pending, 'reward');
    return { ok: true, rankIndex, level, appliedPending: pending, starssPaid: cond.starss };
}
