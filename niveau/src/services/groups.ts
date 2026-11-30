// DESTINATION: niveau/src/services/groups.ts
import db from '../database/database';
import { getUser, addToColumn } from './users';

export const MAX_GROUP_SIZE = 4; // créateur + 3 membres
export const MAX_GROUP_LEVEL = 50;
export const GROUP_BONUS_PER_LEVEL = 0.01;

/** TP nécessaires pour passer du niveau (n-1) au niveau n. */
export function tpCostOfGroupLevel(level: number): number {
    if (level <= 0) return 0;
    if (level <= 5) return level * 100;
    if (level <= 10) return 1_000;
    if (level <= 15) return 2_000;
    if (level <= 20) return 3_000;
    if (level <= 25) return 5_000;
    if (level <= 30) return 10_000;
    if (level <= 35) return 20_000;
    if (level <= 40) return 30_000;
    if (level <= 45) return 40_000;
    return 50_000;
}

export function groupLevelFromTp(totalTp: number): { level: number; into: number; next: number | null } {
    let level = 0;
    let remaining = totalTp;
    while (level < MAX_GROUP_LEVEL) {
        const cost = tpCostOfGroupLevel(level + 1);
        if (remaining < cost) return { level, into: remaining, next: cost };
        remaining -= cost;
        level++;
    }
    return { level, into: remaining, next: null };
}

export interface GroupRow { id: number; name: string; owner_id: string; created_at: number }
export interface GroupMember { user_id: string; username: string; tp: number; joined_at: number }
export interface GroupInfo extends GroupRow {
    members: GroupMember[];
    totalTp: number;
    level: number;
    into: number;
    next: number | null;
}

export function getGroupOfUser(userId: string): GroupRow | undefined {
    return db.prepare(
        'SELECT g.* FROM groups_ g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ?',
    ).get(userId) as GroupRow | undefined;
}

export function getGroupInfo(groupId: number): GroupInfo | undefined {
    const g = db.prepare('SELECT * FROM groups_ WHERE id = ?').get(groupId) as GroupRow | undefined;
    if (!g) return undefined;
    const members = db.prepare(
        `SELECT m.user_id, u.username, u.tp, m.joined_at FROM group_members m
         JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY (m.user_id = ?) DESC, u.tp DESC`,
    ).all(groupId, g.owner_id) as GroupMember[];
    const totalTp = members.reduce((s, m) => s + m.tp, 0);
    return { ...g, members, totalTp, ...groupLevelFromTp(totalTp) };
}

export function groupBonusOf(userId: string): number {
    const g = getGroupOfUser(userId);
    if (!g) return 0;
    const info = getGroupInfo(g.id);
    return info ? info.level * GROUP_BONUS_PER_LEVEL : 0;
}

export function groupLevelOfUser(userId: string): number {
    const g = getGroupOfUser(userId);
    const info = g ? getGroupInfo(g.id) : undefined;
    return info?.level ?? 0;
}

export type GroupResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

export function createGroup(ownerId: string, name: string): GroupResult<number> {
    getUser(ownerId);
    const clean = name.trim();
    if (clean.length < 3 || clean.length > 24) return { ok: false, error: 'Le nom doit faire entre 3 et 24 caractères.' };
    if (getGroupOfUser(ownerId)) return { ok: false, error: 'Tu es déjà dans un groupe.' };
    try {
        const tx = db.transaction(() => {
            const res = db.prepare('INSERT INTO groups_ (name, owner_id, created_at) VALUES (?, ?, ?)').run(clean, ownerId, Date.now());
            const id = Number(res.lastInsertRowid);
            db.prepare('INSERT INTO group_members (user_id, group_id, joined_at) VALUES (?, ?, ?)').run(ownerId, id, Date.now());
            return id;
        });
        return { ok: true, value: tx() };
    } catch {
        return { ok: false, error: 'Ce nom de groupe existe déjà.' };
    }
}

export function addMember(groupId: number, userId: string): GroupResult {
    getUser(userId);
    if (getGroupOfUser(userId)) return { ok: false, error: 'Ce joueur est déjà dans un groupe.' };
    const count = (db.prepare('SELECT COUNT(*) AS c FROM group_members WHERE group_id = ?').get(groupId) as { c: number }).c;
    if (count >= MAX_GROUP_SIZE) return { ok: false, error: `Le groupe est plein (${MAX_GROUP_SIZE} max).` };
    db.prepare('INSERT INTO group_members (user_id, group_id, joined_at) VALUES (?, ?, ?)').run(userId, groupId, Date.now());
    return { ok: true, value: undefined };
}

/** Quitter : le créateur qui part transmet le groupe au plus ancien membre, ou le dissout s'il est seul. */
export function leaveGroup(userId: string): GroupResult<'left' | 'disbanded'> {
    const g = getGroupOfUser(userId);
    if (!g) return { ok: false, error: "Tu n'es dans aucun groupe." };
    const tx = db.transaction((): 'left' | 'disbanded' => {
        db.prepare('DELETE FROM group_members WHERE user_id = ?').run(userId);
        const next = db.prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at LIMIT 1').get(g.id) as { user_id: string } | undefined;
        if (!next) { db.prepare('DELETE FROM groups_ WHERE id = ?').run(g.id); return 'disbanded'; }
        if (g.owner_id === userId) db.prepare('UPDATE groups_ SET owner_id = ? WHERE id = ?').run(next.user_id, g.id);
        return 'left';
    });
    return { ok: true, value: tx() };
}

export function kickMember(ownerId: string, targetId: string): GroupResult {
    const g = getGroupOfUser(ownerId);
    if (!g || g.owner_id !== ownerId) return { ok: false, error: "Seul le créateur peut exclure un membre." };
    if (targetId === ownerId) return { ok: false, error: 'Utilise /groupe quitter.' };
    const res = db.prepare('DELETE FROM group_members WHERE user_id = ? AND group_id = ?').run(targetId, g.id);
    return res.changes ? { ok: true, value: undefined } : { ok: false, error: "Ce joueur n'est pas dans ton groupe." };
}

export function disbandGroup(ownerId: string): GroupResult {
    const g = getGroupOfUser(ownerId);
    if (!g || g.owner_id !== ownerId) return { ok: false, error: 'Seul le créateur peut dissoudre le groupe.' };
    db.prepare('DELETE FROM groups_ WHERE id = ?').run(g.id);
    return { ok: true, value: undefined };
}

export function topGroups(limit = 10, offset = 0): GroupInfo[] {
    const ids = db.prepare('SELECT id FROM groups_').all() as Array<{ id: number }>;
    const start = Math.max(0, Math.trunc(offset));
    return ids
        .map((r) => getGroupInfo(r.id))
        .filter((g): g is GroupInfo => !!g)
        .sort((a, b) => b.level - a.level || b.totalTp - a.totalTp || a.id - b.id)
        .slice(start, start + limit);
}

/** TP gagnés par un membre (messages / vocal). Fonctionne aussi sans groupe (TP individuels). */
export function addTp(userId: string, amount: number): void {
    addToColumn(userId, 'tp', amount);
}
