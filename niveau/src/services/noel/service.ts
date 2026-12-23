// DESTINATION: niveau/src/services/noel/service.ts
import type { Client } from 'discord.js';
import db from '../../database/database';
import { env } from '../../config/env';
import { bus } from '../bus';
import { addBoostHour, grantStarss } from '../economy';
import { addTp } from '../groups';
import { grantXp } from '../progression';
import { giveRoleByName, hasRoleByName } from '../roles';
import { getUser, meta } from '../users';
import { fetchTextChannel, progressBar, sendSafe } from '../../utils/discord';
import { AttachmentBuilder } from 'discord.js';
import { renderNoelCommon, CommonCanvasInput } from '../../render/noel';
import { COLORS, card, v2, v2Edit } from '../../ui/containers';
import { diffDays, fmt, parisDate, shiftDate } from '../../utils/time';
import logger = require('../../utils/logger');
import {
    CALENDAR, COMMON_QUESTS, CommonQuestDef, INDIVIDUAL_BY_KEY, INDIVIDUAL_QUESTS, INDIVIDUAL_SLOTS, IndividualKind,
    Loot, NOEL_DAYS, REACT_MIN_MESSAGES, describeReward, finalRedStars, rollLoot,
} from './config';

// ═══════════════════════════ Calendrier de l'event ═══════════════════════════

/** Numéro de jour de l'event (1 = NOEL_START). Peut être < 1 (avant) ou > 24 (après). */
export function currentDay(now: Date = new Date()): number {
    return diffDays(env.noelStart, parisDate(now)) + 1;
}
export const isEventActive = (): boolean => { const d = currentDay(); return d >= 1 && d <= NOEL_DAYS; };
/** Le 25 décembre : distribution (jour 25 de l'event). */
export const isDistributionTime = (): boolean => currentDay() >= NOEL_DAYS + 1;

// ═══════════════════════════ État des quêtes communes ═══════════════════════════

export interface DayData {
    messages: number;
    general_messages: number;
    general_voice_msgs: number;
    general_gifs: number;
    general_reacted: number;
    general_hours: number[];
    voice_only_start: number | null;
    voice_only_best: number;
    voice_session_best: number;
    voice_max_people: number;
    voice_covered_min: number;
    levels_gained: number;
}

const emptyDay = (): DayData => ({
    messages: 0, general_messages: 0, general_voice_msgs: 0, general_gifs: 0, general_reacted: 0, general_hours: [],
    voice_only_start: null, voice_only_best: 0, voice_session_best: 0, voice_max_people: 0, voice_covered_min: 0, levels_gained: 0,
});

const cache = new Map<number, DayData>();
const dirty = new Set<number>();
const reactedToday = new Set<string>();
const channelSince = new Map<string, number>();

function dayRow(day: number): { status: string; message_id: string | null } {
    db.prepare('INSERT OR IGNORE INTO noel_common (day, status, data) VALUES (?, ?, ?)').run(day, 'open', JSON.stringify(emptyDay()));
    return db.prepare('SELECT status, message_id FROM noel_common WHERE day = ?').get(day) as { status: string; message_id: string | null };
}

export function getDayData(day: number): DayData {
    let d = cache.get(day);
    if (!d) {
        dayRow(day);
        const row = db.prepare('SELECT data FROM noel_common WHERE day = ?').get(day) as { data: string };
        d = { ...emptyDay(), ...(JSON.parse(row.data) as Partial<DayData>) };
        cache.set(day, d);
    }
    return d;
}

function mutate(fn: (d: DayData, day: number) => void): void {
    if (!isEventActive()) return;
    const day = currentDay();
    if (dayRow(day).status !== 'open') return;
    fn(getDayData(day), day);
    dirty.add(day);
}

export function flushState(): void {
    for (const day of dirty) {
        const d = cache.get(day);
        if (d) db.prepare('UPDATE noel_common SET data = ? WHERE day = ?').run(JSON.stringify(d), day);
    }
    dirty.clear();
}

function distinctCount(day: number, kind: 'writer' | 'calendar'): number {
    return (db.prepare('SELECT COUNT(*) AS c FROM noel_common_users WHERE day = ? AND kind = ?').get(day, kind) as { c: number }).c;
}

export function metricValue(def: CommonQuestDef, day: number): number {
    const d = getDayData(day);
    switch (def.metric) {
        case 'messages': return d.messages;
        case 'calendar_opens': return distinctCount(day, 'calendar');
        case 'general_writers': return distinctCount(day, 'writer');
        case 'voice_session_min': return d.voice_session_best;
        case 'general_voice_only': return d.voice_only_best;
        case 'voice_max_people': return d.voice_max_people;
        case 'general_hours': return d.general_hours.length;
        case 'levels_gained': return d.levels_gained;
        case 'voice_covered_min': return d.voice_covered_min;
        case 'general_voice_msgs': return d.general_voice_msgs;
        case 'general_gifs': return d.general_gifs;
        case 'general_react_pct': return d.general_messages >= REACT_MIN_MESSAGES ? (d.general_reacted / d.general_messages) * 100 : 0;
    }
}

/** Renvoie le nouveau statut éventuel d'une journée (null = inchangé). `final` = fin de journée. */
export function evaluateDay(def: CommonQuestDef, value: number, final: boolean): 'success' | 'failed' | null {
    if (def.mode === 'reach') return value >= def.goal ? 'success' : final ? 'failed' : null;
    if (def.mode === 'limit') return value >= def.goal ? 'failed' : final ? 'success' : null;
    return final ? (value >= def.goal ? 'success' : 'failed') : null;
}

export function yellowStars(): number {
    const earned = (db.prepare("SELECT COUNT(*) AS c FROM noel_common WHERE status = 'success'").get() as { c: number }).c;
    return earned + Number(meta('noel_bonus_yellow_stars') ?? 0);
}

export function addBonusYellowStars(amount: number): number {
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Le nombre d’étoiles à ajouter doit être un entier positif.');
    if (meta('noel_distributed')) throw new Error('La distribution des récompenses de Noël a déjà eu lieu.');
    const bonus = Number(meta('noel_bonus_yellow_stars') ?? 0) + amount;
    meta('noel_bonus_yellow_stars', bonus);
    return yellowStars();
}

export function dayStatuses(): Array<'success' | 'failed' | 'open' | 'future'> {
    const rows = db.prepare('SELECT day, status FROM noel_common').all() as Array<{ day: number; status: string }>;
    const map = new Map(rows.map((r) => [r.day, r.status]));
    const today = currentDay();
    return Array.from({ length: NOEL_DAYS }, (_, i) => {
        const day = i + 1;
        const s = map.get(day);
        if (s === 'success' || s === 'failed') return s;
        return day <= today ? 'open' : 'future';
    });
}

// ═══════════════════════════ Hooks d'activité (appelés par les events) ═══════════════════════════

export interface NoelMessageInfo {
    userId: string;
    isGeneral: boolean;
    isVoiceMessage: boolean;
    voiceSeconds: number;
    isGif: boolean;
    images: number;
    inMedias: boolean;
}

export function onMessage(info: NoelMessageInfo): void {
    mutate((d, day) => {
        d.messages += 1;
        if (!info.isGeneral) return;
        d.general_messages += 1;
        db.prepare("INSERT OR IGNORE INTO noel_common_users (day, kind, user_id) VALUES (?, 'writer', ?)").run(day, info.userId);
        const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
        if (!d.general_hours.includes(hour)) d.general_hours.push(hour);
        if (info.isGif) d.general_gifs += 1;
        if (info.isVoiceMessage) {
            d.general_voice_msgs += 1;
            const now = Date.now();
            if (d.voice_only_start === null) d.voice_only_start = now;
            d.voice_only_best = Math.max(d.voice_only_best, (now - d.voice_only_start) / 60_000);
        } else {
            d.voice_only_start = null;
        }
    });
    handleIndividual(info.userId, { t: 'message', images: info.inMedias ? info.images : 0, voiceSeconds: info.isVoiceMessage ? info.voiceSeconds : 0 });
}

export function onGeneralReaction(messageId: string): void {
    if (reactedToday.has(messageId)) return;
    reactedToday.add(messageId);
    mutate((d) => { d.general_reacted += 1; });
}

export interface VoiceChannelSnapshot { channelId: string; count: number }

/** Appelé chaque minute avec l'état des salons vocaux du serveur. */
export function onVoiceSnapshot(channels: VoiceChannelSnapshot[]): void {
    const now = Date.now();
    const present = new Set(channels.map((c) => c.channelId));
    for (const id of [...channelSince.keys()]) if (!present.has(id)) channelSince.delete(id);
    for (const c of channels) if (!channelSince.has(c.channelId)) channelSince.set(c.channelId, now);
    mutate((d) => {
        if (channels.length) d.voice_covered_min += 1;
        for (const c of channels) {
            d.voice_max_people = Math.max(d.voice_max_people, c.count);
            const since = channelSince.get(c.channelId) ?? now;
            d.voice_session_best = Math.max(d.voice_session_best, (now - since) / 60_000);
        }
    });
}

export function onLevelsGained(n: number): void {
    mutate((d) => { d.levels_gained += n; });
}

// ═══════════════════════════ Étoiles rouges ═══════════════════════════

function ensureNoelUser(userId: string): void {
    db.prepare('INSERT OR IGNORE INTO noel_user (user_id) VALUES (?)').run(userId);
}

export function addRedStars(userId: string, n: number): void {
    ensureNoelUser(userId);
    db.prepare('UPDATE noel_user SET red_stars = red_stars + ? WHERE user_id = ?').run(n, userId);
}

export function getRedStars(userId: string): number {
    ensureNoelUser(userId);
    return (db.prepare('SELECT red_stars FROM noel_user WHERE user_id = ?').get(userId) as { red_stars: number }).red_stars;
}

export function totalRedStars(): number {
    return (db.prepare('SELECT COALESCE(SUM(red_stars), 0) AS s FROM noel_user').get() as { s: number }).s;
}

// ═══════════════════════════ Quêtes individuelles (3 cases) ═══════════════════════════

export interface Slot { slot: number; key: IndividualKind; progress: number }

function pickQuestKey(exclude: IndividualKind[]): IndividualKind {
    const pool = INDIVIDUAL_QUESTS.filter((q) => !exclude.includes(q.key));
    const list = pool.length ? pool : INDIVIDUAL_QUESTS;
    return list[Math.floor(Math.random() * list.length)].key;
}

export function getSlots(userId: string): Slot[] {
    getUser(userId);
    let rows = db.prepare('SELECT slot, quest_key AS key, progress FROM noel_slots WHERE user_id = ? ORDER BY slot').all(userId) as Slot[];
    for (let s = 0; s < INDIVIDUAL_SLOTS; s++) {
        if (rows.some((r) => r.slot === s)) continue;
        const key = pickQuestKey(rows.map((r) => r.key));
        db.prepare("INSERT INTO noel_slots (user_id, slot, quest_key, progress, data) VALUES (?, ?, ?, 0, '{}')").run(userId, s, key);
        rows = db.prepare('SELECT slot, quest_key AS key, progress FROM noel_slots WHERE user_id = ? ORDER BY slot').all(userId) as Slot[];
    }
    return rows;
}

export function getAchievements(userId: string): IndividualKind[] {
    return (db.prepare('SELECT quest_key FROM noel_achievements WHERE user_id = ?').all(userId) as Array<{ quest_key: IndividualKind }>).map((r) => r.quest_key);
}

type IndEvent =
    | { t: 'message'; images: number; voiceSeconds: number }
    | { t: 'voice' }
    | { t: 'levelUp'; gained: number }
    | { t: 'minigame' };

function handleIndividual(userId: string, ev: IndEvent): void {
    if (!isEventActive()) return;
    for (const s of getSlots(userId)) {
        const def = INDIVIDUAL_BY_KEY.get(s.key)!;
        let add = 0;
        if (def.key === 'msg50' && ev.t === 'message') add = 1;
        if (def.key === 'voicemsg3' && ev.t === 'message' && ev.voiceSeconds >= 10) add = 1;
        if (def.key === 'image' && ev.t === 'message' && ev.images > 0) add = 1;
        if (def.key === 'voice30' && ev.t === 'voice') add = 1;
        if (def.key === 'levelup' && ev.t === 'levelUp') add = ev.gained;
        if (def.key === 'minigame' && ev.t === 'minigame') add = 1;
        if (!add) continue;

        const progress = s.progress + add;
        if (progress < def.goal) {
            db.prepare('UPDATE noel_slots SET progress = ? WHERE user_id = ? AND slot = ?').run(progress, userId, s.slot);
            continue;
        }
        // Terminée : récompense, succès exclusif (1ère fois), remplacement de la case.
        grantStarss(userId, def.starss);
        addRedStars(userId, def.redStars);
        db.prepare('INSERT OR IGNORE INTO noel_achievements (user_id, quest_key, at) VALUES (?, ?, ?)').run(userId, def.key, Date.now());
        const others = (db.prepare('SELECT quest_key AS key FROM noel_slots WHERE user_id = ? AND slot <> ?').all(userId, s.slot) as Array<{ key: IndividualKind }>).map((r) => r.key);
        db.prepare("UPDATE noel_slots SET quest_key = ?, progress = 0, data = '{}' WHERE user_id = ? AND slot = ?").run(pickQuestKey(others), userId, s.slot);
    }
}

export function onVoiceMinute(userId: string): void { handleIndividual(userId, { t: 'voice' }); }

// ═══════════════════════════ Calendrier de l'Avent ═══════════════════════════

export type OpenCalendarResult =
    | { ok: true; day: number; text: string }
    | { ok: false; reason: 'inactive' | 'already' };

export function openCalendar(userId: string): OpenCalendarResult {
    if (!isEventActive()) return { ok: false, reason: 'inactive' };
    const day = currentDay();
    ensureNoelUser(userId);
    const row = db.prepare('SELECT calendar_days FROM noel_user WHERE user_id = ?').get(userId) as { calendar_days: string };
    const days = JSON.parse(row.calendar_days) as number[];
    if (days.includes(day)) return { ok: false, reason: 'already' };
    days.push(day);
    db.prepare('UPDATE noel_user SET calendar_days = ? WHERE user_id = ?').run(JSON.stringify(days), userId);
    db.prepare("INSERT OR IGNORE INTO noel_common_users (day, kind, user_id) VALUES (?, 'calendar', ?)").run(day, userId);

    const reward = CALENDAR[day - 1];
    switch (reward.kind) {
        case 'red': addRedStars(userId, reward.n); break;
        case 'starss': grantStarss(userId, reward.n); break;
        case 'xp': grantXp(userId, reward.n, 'reward'); break;
        case 'tp': addTp(userId, reward.n); break;
        case 'boost': addBoostHour(userId, reward.what, 1); break;
    }
    dirty.add(day);
    return { ok: true, day, text: describeReward(reward) };
}

export function calendarOpenedDays(userId: string): number[] {
    ensureNoelUser(userId);
    return JSON.parse((db.prepare('SELECT calendar_days FROM noel_user WHERE user_id = ?').get(userId) as { calendar_days: string }).calendar_days) as number[];
}

// ═══════════════════════════ Rendu du salon « quête commune » ═══════════════════════════

export interface CommonView { title: string; quest: string; bar: string; status: 'open' | 'success' | 'failed'; statusText: string; footer: string; color: number }

export function commonView(day: number): CommonView {
    const def = COMMON_QUESTS[day - 1];
    const status = ((db.prepare('SELECT status FROM noel_common WHERE day = ?').get(day) as { status: string } | undefined)?.status ?? 'open') as CommonView['status'];
    const value = metricValue(def, day);
    const shown = def.mode === 'limit' ? value : Math.min(value, def.goal);
    const ratio = def.mode === 'limit' ? (value >= def.goal ? 1 : value / def.goal) : value / def.goal;
    const target = def.mode === 'limit' ? `moins de ${fmt(def.goal)} ${def.unit}` : `${fmt(def.goal)} ${def.unit}`;
    return {
        title: `🎄 Quête commune — Jour ${day}/${NOEL_DAYS}`,
        quest: def.title,
        bar: `${progressBar(ratio)} **${fmt(shown)}** / ${target}`,
        status,
        statusText: status === 'success' ? '⭐ **Étoile commune gagnée !**' : status === 'failed' ? '❌ **Étoile perdue.**' : '⏳ En cours (jusqu’à minuit)',
        footer: `⭐ Étoiles communes : ${yellowStars()}/${NOEL_DAYS}`,
        color: status === 'success' ? COLORS.ok : status === 'failed' ? COLORS.error : COLORS.noel,
    };
}

/** Texte brut (comparaison / tests) — le salon reçoit la version Container (renderCommonCard). */
export function renderCommonMessage(day: number): string {
    const v = commonView(day);
    return [v.title, v.quest, '', v.bar, v.statusText, '', v.footer].join('\n');
}

export function renderCommonCard(day: number) {
    const v = commonView(day);
    return card({ title: v.title, description: `**${v.quest}**\n\n${v.bar}\n${v.statusText}`, color: v.color, footer: v.footer });
}

/** Données du canvas « quête commune » (vraie barre de progression). */
export function commonCanvasInput(day: number): CommonCanvasInput {
    const def = COMMON_QUESTS[day - 1];
    const v = commonView(day);
    return {
        day, days: NOEL_DAYS, title: def.title, value: metricValue(def, day), goal: def.goal, unit: def.unit, mode: def.mode,
        status: v.status, statuses: dayStatuses(), yellow: yellowStars(),
    };
}

/** Container + image du jour : canvas, avec repli texte si le rendu échoue. */
export async function commonMessage(day: number): Promise<{ container: ReturnType<typeof card>; files?: AttachmentBuilder[] }> {
    const v = commonView(day);
    try {
        const png = await renderNoelCommon(commonCanvasInput(day));
        return {
            container: card({ image: 'quete-commune.png', imageAlt: `${v.title} — ${v.quest}. ${v.statusText}`, color: v.color, footer: v.footer }),
            files: [new AttachmentBuilder(png, { name: 'quete-commune.png' })],
        };
    } catch (e) {
        logger.warn(`[noel] canvas quête commune : ${(e as Error).message}`);
        return { container: renderCommonCard(day) };
    }
}

// ═══════════════════════════ Distribution du 25 décembre ═══════════════════════════

export function lootToText(l: Loot): string {
    switch (l.kind) {
        case 'starss': return `${fmt(l.n)} starss`;
        case 'xp': return `${fmt(l.n)} XP`;
        case 'tp': return `${fmt(l.n)} TP`;
        case 'role': return l.which === 'king' ? `Rôle « ${env.noelRoleKing} » 👑` : `Rôle « ${env.noelRoleStar} » ⭐`;
    }
}

async function applyLoot(client: Client, userId: string, l: Loot): Promise<Loot> {
    switch (l.kind) {
        case 'starss': grantStarss(userId, l.n); break;
        case 'xp': grantXp(userId, l.n, 'reward'); break;
        case 'tp': addTp(userId, l.n); break;
        case 'role': {
            const name = l.which === 'king' ? env.noelRoleKing : env.noelRoleStar;
            if (await hasRoleByName(client, userId, name)) {
                grantStarss(userId, 10_000); // doublon : compensation
                return { kind: 'starss', n: 10_000 };
            }
            await giveRoleByName(client, userId, name);
            break;
        }
    }
    return l;
}

export async function distributeStars(client: Client): Promise<void> {
    if (meta('noel_distributed')) return;
    meta('noel_distributed', Date.now());
    const yellow = yellowStars();
    const users = db.prepare('SELECT user_id, red_stars FROM noel_user WHERE red_stars > 0 AND distributed = 0').all() as Array<{ user_id: string; red_stars: number }>;
    const lines: Array<{ userId: string; stars: number }> = [];
    for (const u of users) {
        const stars = finalRedStars(u.red_stars, yellow);
        const results: string[] = [];
        for (let i = 0; i < stars; i++) results.push(lootToText(await applyLoot(client, u.user_id, rollLoot())));
        db.prepare('UPDATE noel_user SET distributed = 1 WHERE user_id = ?').run(u.user_id);
        lines.push({ userId: u.user_id, stars });
        const summary = new Map<string, number>();
        for (const r of results) summary.set(r, (summary.get(r) ?? 0) + 1);
        const text = [...summary.entries()].map(([k, v]) => `• ${v}× ${k}`).join('\n') || '• (aucune étoile)';
        try {
            const user = await client.users.fetch(u.user_id);
            await user.send(v2(card({
                title: '🎅 Le traîneau a livré les cadeaux !',
                description: `Tu avais farmé **${u.red_stars}** étoiles rouges, le serveur a réuni **${yellow}/${NOEL_DAYS}** étoiles communes → **${stars}** étoiles ouvertes.\n${text}`,
                color: COLORS.noel,
            })) as never);
        } catch { /* MP fermés */ }
    }
    lines.sort((a, b) => b.stars - a.stars);
    const top = lines.slice(0, 10).map((l, i) => `${i + 1}. <@${l.userId}> — ${l.stars} 🔴`).join('\n') || '—';
    await sendSafe(client, env.channels.noelCommon ?? env.channels.general, v2(card({
        title: '🎅 Le traîneau est réparé… ou presque !',
        description: `Le serveur a réuni **${yellow}/${NOEL_DAYS}** étoiles communes : les cadeaux sont distribués (détails en MP).`,
        fields: [{ name: 'Top des étoiles rouges ouvertes', value: top }],
        color: COLORS.noel,
    })));
}

// ═══════════════════════════ Tick (toutes les 30 s) ═══════════════════════════

export async function tick(client: Client): Promise<void> {
    try {
        const today = currentDay();
        const start = env.noelStart;

        // 1) Clôture des journées passées encore ouvertes.
        for (let day = 1; day <= Math.min(NOEL_DAYS, today - 1); day++) {
            const row = dayRow(day);
            if (row.status !== 'open') continue;
            const def = COMMON_QUESTS[day - 1];
            const verdict = evaluateDay(def, metricValue(def, day), true) ?? 'failed';
            db.prepare('UPDATE noel_common SET status = ? WHERE day = ?').run(verdict, day);
            await refreshCommonMessage(client, day);
        }

        // 2) Journée en cours : verdict anticipé + message de progression.
        if (today >= 1 && today <= NOEL_DAYS) {
            const def = COMMON_QUESTS[today - 1];
            const row = dayRow(today);
            if (row.status === 'open') {
                const verdict = evaluateDay(def, metricValue(def, today), false);
                if (verdict) {
                    db.prepare('UPDATE noel_common SET status = ? WHERE day = ?').run(verdict, today);
                    if (verdict === 'success') await sendSafe(client, env.channels.noelCommon, v2(card({ description: `⭐ **Étoile commune du jour ${today} gagnée !** (${yellowStars()}/${NOEL_DAYS})`, color: COLORS.ok })));
                    else await sendSafe(client, env.channels.noelCommon, v2(card({ description: `❌ La quête commune du jour ${today} est perdue.`, color: COLORS.error })));
                }
            }
            await refreshCommonMessage(client, today);
        }

        flushState();

        // 3) 25 décembre : distribution.
        if (today >= NOEL_DAYS + 1 && shiftDate(start, NOEL_DAYS) <= parisDate()) await distributeStars(client);
    } catch (e) {
        logger.error(`[noel] tick : ${(e as Error).stack || e}`);
    }
}

const lastRendered = new Map<number, string>();

async function refreshCommonMessage(client: Client, day: number): Promise<void> {
    const channelId = env.channels.noelCommon;
    if (!channelId) return;
    const content = renderCommonMessage(day);
    if (lastRendered.get(day) === content) return;
    const row = dayRow(day);
    const ch = await fetchTextChannel(client, channelId);
    if (!ch) return;
    try {
        if (row.message_id) {
            const msg = await (ch as unknown as import('discord.js').TextChannel).messages.fetch(row.message_id).catch(() => null);
            if (msg) {
                const { container, files } = await commonMessage(day);
                await msg.edit(v2Edit(container, { files }) as never);
                lastRendered.set(day, content);
                return;
            }
        }
        const { container, files } = await commonMessage(day);
        const sent = await sendSafe(client, channelId, v2(container, { files }));
        if (sent) {
            db.prepare('UPDATE noel_common SET message_id = ? WHERE day = ?').run(sent.id, day);
            lastRendered.set(day, content);
        }
    } catch (e) {
        logger.warn(`[noel] rafraîchissement du message du jour ${day} impossible : ${(e as Error).message}`);
    }
}

export function initNoel(client: Client): void {
    bus.onT('levelUp', ({ userId, gained }) => {
        onLevelsGained(gained);
        handleIndividual(userId, { t: 'levelUp', gained });
    });
    bus.onT('minigameWin', ({ userId }) => handleIndividual(userId, { t: 'minigame' }));
    setInterval(() => void tick(client), 30_000).unref();
    void tick(client);
}

/** Remet à zéro tout l'event (commande admin). */
export function resetNoel(): void {
    for (const t of ['noel_user', 'noel_slots', 'noel_achievements', 'noel_common', 'noel_common_users']) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare("DELETE FROM meta WHERE key IN ('noel_distributed', 'noel_bonus_yellow_stars')").run();
    cache.clear(); dirty.clear(); reactedToday.clear(); lastRendered.clear(); channelSince.clear();
}