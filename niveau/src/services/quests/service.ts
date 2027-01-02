// DESTINATION: niveau/src/services/quests/service.ts
import db from '../../database/database';
import { RANKS } from '../../config/ranks';
import { bus } from '../bus';
import { grantStarss, spendStarss } from '../economy';
import { grantXp, QuestStats } from '../progression';
import { getUser } from '../users';
import { QUESTS, QUESTS_BY_RARITY, QUEST_BY_KEY, QuestDef, RARITIES, REROLL_PRICE, Rarity, getQuestStarssReward, getLegacyQuestStarssReward } from './definitions';

interface StateRow { user_id: string; rarity: Rarity; quest_key: string; progress: number; data: string }
export interface ActiveQuest { def: QuestDef; progress: number }

const pickRandom = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

function doneKeys(userId: string): Set<string> {
    const rows = db.prepare('SELECT quest_key FROM quest_done WHERE user_id = ?').all(userId) as Array<{ quest_key: string }>;
    return new Set(rows.map((r) => r.quest_key));
}

function isEligible(def: QuestDef, level: number): boolean {
    return def.kind !== 'reach_level' || level < def.goal;
}

/** Garantit qu'une quête (non terminée) est assignée pour chaque rareté. */
export function ensureQuests(userId: string): void {
    const level = getUser(userId).level;
    const done = doneKeys(userId);
    for (const rarity of RARITIES) {
        const existing = db.prepare('SELECT quest_key FROM quest_state WHERE user_id = ? AND rarity = ?').get(userId, rarity) as { quest_key: string } | undefined;
        if (existing) {
            const def = QUEST_BY_KEY.get(existing.quest_key);
            if (!def || isEligible(def, level)) continue;
            db.prepare('DELETE FROM quest_state WHERE user_id = ? AND rarity = ?').run(userId, rarity);
        }
        const pool = QUESTS_BY_RARITY(rarity).filter((d) => !done.has(d.key) && isEligible(d, level));
        if (!pool.length) {
            const achieved = QUESTS_BY_RARITY(rarity).find((d) =>
                !done.has(d.key) && d.kind === 'reach_level' && !isEligible(d, level),
            );
            if (achieved) complete(userId, achieved);
            continue;
        }
        assign(userId, pickRandom(pool));
    }
}

function assign(userId: string, def: QuestDef): void {
    const initial = def.kind === 'reach_level' ? getUser(userId).level : 0;
    db.prepare(
        `INSERT INTO quest_state (user_id, rarity, quest_key, progress, data) VALUES (?, ?, ?, ?, '{}')
         ON CONFLICT(user_id, rarity) DO UPDATE SET quest_key = excluded.quest_key, progress = excluded.progress, data = '{}'`,
    ).run(userId, def.rarity, def.key, initial);
}

export function getActiveQuests(userId: string): Partial<Record<Rarity, ActiveQuest>> {
    ensureQuests(userId);
    const rows = db.prepare('SELECT * FROM quest_state WHERE user_id = ?').all(userId) as StateRow[];
    const out: Partial<Record<Rarity, ActiveQuest>> = {};
    for (const r of rows) {
        const def = QUEST_BY_KEY.get(r.quest_key);
        if (def) out[r.rarity] = { def, progress: r.progress };
    }
    return out;
}

export function getCompletedKeys(userId: string): Array<{ quest_key: string; rarity: Rarity; done_at: number }> {
    return db.prepare('SELECT quest_key, rarity, done_at FROM quest_done WHERE user_id = ? ORDER BY done_at').all(userId) as Array<{ quest_key: string; rarity: Rarity; done_at: number }>;
}

export function getQuestStats(userId: string): QuestStats & { byRarity: Record<Rarity, { done: number; total: number }> } {
    const done = doneKeys(userId);
    const byRarity = {} as Record<Rarity, { done: number; total: number }>;
    for (const r of RARITIES) {
        const list = QUESTS_BY_RARITY(r);
        byRarity[r] = { done: list.filter((d) => done.has(d.key)).length, total: list.length };
    }
    return {
        totalPct: (done.size / QUESTS.length) * 100,
        mythicPct: (byRarity.mythique.done / byRarity.mythique.total) * 100,
        starDone: byRarity.star.done,
        byRarity,
    };
}

function complete(userId: string, def: QuestDef): void {
    const tx = db.transaction(() => {
        db.prepare('DELETE FROM quest_state WHERE user_id = ? AND rarity = ?').run(userId, def.rarity);
        db.prepare('INSERT OR IGNORE INTO quest_done (user_id, quest_key, rarity, done_at) VALUES (?, ?, ?, ?)').run(userId, def.key, def.rarity, Date.now());
        const legacy = getLegacyQuestStarssReward(def);
        const current = getQuestStarssReward(def);
        if (current > legacy) {
            db.prepare(
                'INSERT OR IGNORE INTO quest_reward_adjustments (user_id, quest_key, amount, adjusted_at) VALUES (?, ?, ?, ?)',
            ).run(userId, def.key, current - legacy, Date.now());
        }
    });
    tx();
    const starssReward = getQuestStarssReward(def);
    if (starssReward) grantStarss(userId, starssReward);
    if (def.reward.xp) grantXp(userId, def.reward.xp, 'reward');
    ensureQuests(userId);
    bus.emitT('questDone', { userId, questKey: def.key, rarity: def.rarity });
}

/** Verse une seule fois aux membres la différence entre l’ancien montant et le nouveau montant. */
export function retroactivelyGrantQuestRewardBonuses(): number {
    const findDone = db.prepare('SELECT user_id, quest_key FROM quest_done');
    const insertAdjustment = db.prepare(
        'INSERT OR IGNORE INTO quest_reward_adjustments (user_id, quest_key, amount, adjusted_at) VALUES (?, ?, ?, ?)',
    );
    const addStars = db.prepare('UPDATE users SET starss = starss + ? WHERE id = ?');
    const ensureUser = db.prepare("INSERT OR IGNORE INTO users (id, username, created_at) VALUES (?, 'unknown', ?)");
    let adjusted = 0;

    const tx = db.transaction(() => {
        for (const row of findDone.all() as Array<{ user_id: string; quest_key: string }>) {
            const def = QUEST_BY_KEY.get(row.quest_key);
            if (!def) continue;
            const legacy = getLegacyQuestStarssReward(def);
            const current = getQuestStarssReward(def);
            const bonus = current - legacy;
            if (bonus <= 0) continue;

            ensureUser.run(row.user_id, Date.now());
            const inserted = insertAdjustment.run(row.user_id, row.quest_key, bonus, Date.now());
            if (inserted.changes > 0) {
                addStars.run(bonus, row.user_id);
                adjusted += bonus;
            }
        }
    });
    tx();
    return adjusted;
}

function setProgress(userId: string, rarity: Rarity, progress: number, data?: object): void {
    if (data) db.prepare('UPDATE quest_state SET progress = ?, data = ? WHERE user_id = ? AND rarity = ?').run(progress, JSON.stringify(data), userId, rarity);
    else db.prepare('UPDATE quest_state SET progress = ? WHERE user_id = ? AND rarity = ?').run(progress, userId, rarity);
}

export type QuestEvent =
    | { t: 'message'; content: string; images: number; inMedias: boolean; repliedRankIndex: number | null }
    | { t: 'reaction'; messageId: string }
    | { t: 'levelUp'; gained: number; level: number }
    | { t: 'voice'; sessionMinutes: number }
    | { t: 'minigame' };

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Fait avancer les quêtes actives d'un joueur selon l'événement reçu. */
export function handleQuestEvent(userId: string, ev: QuestEvent): void {
    const active = getActiveQuests(userId);
    for (const rarity of RARITIES) {
        const a = active[rarity];
        if (!a) continue;
        const { def } = a;
        const row = db.prepare('SELECT data FROM quest_state WHERE user_id = ? AND rarity = ?').get(userId, rarity) as { data: string } | undefined;
        const data = JSON.parse(row?.data || '{}') as Record<string, unknown>;
        let progress = a.progress;
        let newData: object | undefined;

        switch (def.kind) {
            case 'say':
                if (ev.t === 'message' && new RegExp(`(^|[^a-z0-9])${def.params!.word}([^a-z0-9]|$)`).test(normalize(ev.content))) progress = def.goal;
                break;
            case 'messages':
                if (ev.t === 'message') progress += 1;
                break;
            case 'messages24h':
                if (ev.t === 'message') {
                    const now = Date.now();
                    let start = Number(data.start) || now;
                    let count = Number(data.count) || 0;
                    if (now - start > 86_400_000) { start = now; count = 0; }
                    count += 1;
                    progress = count;
                    newData = { start, count };
                }
                break;
            case 'reply_rank': {
                if (ev.t === 'message' && ev.repliedRankIndex !== null) {
                    const needed = RANKS.findIndex((r) => r.key === def.params!.rank);
                    if (ev.repliedRankIndex >= needed) progress = def.goal;
                }
                break;
            }
            case 'reach_level':
                if (ev.t === 'levelUp') progress = ev.level;
                break;
            case 'level_up':
                if (ev.t === 'levelUp') progress += ev.gained;
                break;
            case 'images':
                if (ev.t === 'message' && ev.inMedias && ev.images > 0) progress += ev.images;
                break;
            case 'reactions':
                if (ev.t === 'reaction') {
                    const seen = (data.seen as string[]) || [];
                    if (!seen.includes(ev.messageId)) {
                        seen.push(ev.messageId);
                        progress = seen.length;
                        newData = { seen };
                    }
                }
                break;
            case 'minigame':
                if (ev.t === 'minigame') progress += 1;
                break;
            case 'voice_total':
                if (ev.t === 'voice') progress += 1;
                break;
            case 'voice_session':
                if (ev.t === 'voice') progress = Math.max(progress, ev.sessionMinutes);
                break;
        }

        if (progress === a.progress && !newData) continue;
        if (progress >= def.goal) complete(userId, def);
        else setProgress(userId, rarity, progress, newData);
    }
}

export type RerollResult = { ok: true; def: QuestDef } | { ok: false; reason: 'funds' | 'none' | 'noquest' };

export function rerollQuest(userId: string, rarity: Rarity): RerollResult {
    const active = getActiveQuests(userId)[rarity];
    if (!active) return { ok: false, reason: 'noquest' };
    const done = doneKeys(userId);
    const level = getUser(userId).level;
    const pool = QUESTS_BY_RARITY(rarity).filter((d) => !done.has(d.key) && d.key !== active.def.key && isEligible(d, level));
    if (!pool.length) return { ok: false, reason: 'none' };
    if (!spendStarss(userId, REROLL_PRICE)) return { ok: false, reason: 'funds' };
    const def = pickRandom(pool);
    assign(userId, def);
    return { ok: true, def };
}

/** Appelé au démarrage : branche les quêtes sur le bus interne. */
export function initQuests(): void {
    retroactivelyGrantQuestRewardBonuses();
    bus.onT('levelUp', ({ userId, gained, level }) => handleQuestEvent(userId, { t: 'levelUp', gained, level }));
    bus.onT('minigameWin', ({ userId }) => handleQuestEvent(userId, { t: 'minigame' }));
}
