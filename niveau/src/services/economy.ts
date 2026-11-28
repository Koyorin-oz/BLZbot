// DESTINATION: niveau/src/services/economy.ts
import db from '../database/database';
import { getUser, addToColumn, setColumns } from './users';

export const PAY_COOLDOWN_MS = 6 * 60 * 60 * 1000;
export const BOOST_PRICE = 50_000;
export const BOOST_DURATION_MS = 60 * 60 * 1000;
export const BOOST_BUY_COOLDOWN_MS = 3 * 60 * 60 * 1000;

export function grantStarss(userId: string, amount: number): void {
    if (!Number.isFinite(amount) || amount === 0) return;
    addToColumn(userId, 'starss', Math.trunc(amount));
}

/** Retire des starss de façon atomique. Renvoie false si solde insuffisant. */
export function spendStarss(userId: string, amount: number): boolean {
    getUser(userId);
    const res = db.prepare('UPDATE users SET starss = starss - ? WHERE id = ? AND starss >= ?').run(amount, userId, amount);
    return res.changes > 0;
}

export type BoostKind = 'xp' | 'starss';

const BOOST_COLUMNS: Record<BoostKind, { until: 'xp_boost_until' | 'starss_boost_until'; buy: 'last_buy_xp_boost_ms' | 'last_buy_starss_boost_ms' }> = {
    xp: { until: 'xp_boost_until', buy: 'last_buy_xp_boost_ms' },
    starss: { until: 'starss_boost_until', buy: 'last_buy_starss_boost_ms' },
};

/** Ajoute 1h de boost (cumulé à la suite d'un boost déjà actif). Utilisé par la boutique et par le calendrier de Noël. */
export function addBoostHour(userId: string, kind: BoostKind, hours = 1): number {
    const user = getUser(userId);
    const col = BOOST_COLUMNS[kind].until;
    const base = Math.max(Date.now(), user[col]);
    const until = base + hours * BOOST_DURATION_MS;
    setColumns(userId, { [col]: until });
    return until;
}

export type BuyBoostResult =
    | { ok: true; until: number }
    | { ok: false; reason: 'cooldown'; retryAt: number }
    | { ok: false; reason: 'funds'; missing: number };

export function buyBoost(userId: string, kind: BoostKind): BuyBoostResult {
    const user = getUser(userId);
    const cols = BOOST_COLUMNS[kind];
    const retryAt = user[cols.buy] + BOOST_BUY_COOLDOWN_MS;
    if (Date.now() < retryAt) return { ok: false, reason: 'cooldown', retryAt };
    if (!spendStarss(userId, BOOST_PRICE)) return { ok: false, reason: 'funds', missing: BOOST_PRICE - user.starss };
    setColumns(userId, { [cols.buy]: Date.now() });
    return { ok: true, until: addBoostHour(userId, kind) };
}

export type PayResult =
    | { ok: true }
    | { ok: false; reason: 'cooldown'; retryAt: number }
    | { ok: false; reason: 'funds' | 'self' | 'amount' };

/** /payer : une fois toutes les 6 h. */
export function payUser(fromId: string, toId: string, amount: number): PayResult {
    if (fromId === toId) return { ok: false, reason: 'self' };
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, reason: 'amount' };
    const from = getUser(fromId);
    const retryAt = from.last_pay_ms + PAY_COOLDOWN_MS;
    if (Date.now() < retryAt) return { ok: false, reason: 'cooldown', retryAt };
    getUser(toId);
    const tx = db.transaction(() => {
        const res = db.prepare('UPDATE users SET starss = starss - ?, last_pay_ms = ? WHERE id = ? AND starss >= ?').run(amount, Date.now(), fromId, amount);
        if (!res.changes) return false;
        db.prepare('UPDATE users SET starss = starss + ? WHERE id = ?').run(amount, toId);
        return true;
    });
    return tx() ? { ok: true } : { ok: false, reason: 'funds' };
}
