// DESTINATION: niveau/src/services/users.ts
import db from '../database/database';

export interface UserRow {
    id: string;
    username: string;
    xp: number;
    level: number;
    rank_index: number;
    pending_xp: number;
    starss: number;
    tp: number;
    messages: number;
    voice_minutes: number;
    images: number;
    minigames_won: number;
    streak: number;
    streak_record: number;
    streak_validated_date: string | null;
    streak_today_date: string | null;
    streak_today_messages: number;
    streak_today_voice: number;
    xp_boost_until: number;
    starss_boost_until: number;
    last_pay_ms: number;
    last_buy_xp_boost_ms: number;
    last_buy_starss_boost_ms: number;
    shown_achievements: string;
    created_at: number;
}

const selectUser = db.prepare('SELECT * FROM users WHERE id = ?');
const insertUser = db.prepare('INSERT OR IGNORE INTO users (id, username, created_at) VALUES (?, ?, ?)');
const renameUser = db.prepare('UPDATE users SET username = ? WHERE id = ? AND username <> ?');

export function getUser(id: string, username?: string): UserRow {
    insertUser.run(id, username || 'unknown', Date.now());
    if (username) renameUser.run(username, id, username);
    return selectUser.get(id) as UserRow;
}

export function findUser(id: string): UserRow | undefined {
    return selectUser.get(id) as UserRow | undefined;
}

const NUMERIC_COLUMNS = new Set([
    'xp', 'level', 'rank_index', 'pending_xp', 'starss', 'tp', 'messages', 'voice_minutes', 'images',
    'minigames_won', 'streak', 'streak_record', 'streak_today_messages', 'streak_today_voice',
    'xp_boost_until', 'starss_boost_until', 'last_pay_ms', 'last_buy_xp_boost_ms', 'last_buy_starss_boost_ms',
]);

/** Incrémente un compteur numérique (nom de colonne validé en liste blanche). */
export function addToColumn(userId: string, column: string, amount: number): void {
    if (!NUMERIC_COLUMNS.has(column)) throw new Error(`Colonne interdite : ${column}`);
    getUser(userId);
    db.prepare(`UPDATE users SET ${column} = ${column} + ? WHERE id = ?`).run(Math.trunc(amount), userId);
}

export function setColumns(userId: string, values: Record<string, number | string | null>): void {
    getUser(userId);
    const keys = Object.keys(values);
    for (const k of keys) if (!NUMERIC_COLUMNS.has(k) && !['username', 'streak_validated_date', 'streak_today_date', 'shown_achievements'].includes(k)) {
        throw new Error(`Colonne interdite : ${k}`);
    }
    const set = keys.map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE users SET ${set} WHERE id = @id`).run({ ...values, id: userId });
}

export function meta(key: string): string | null;
export function meta(key: string, value: string | number): void;
export function meta(key: string, value?: string | number): string | null | void {
    if (value === undefined) {
        const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
        return row ? row.value : null;
    }
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}
