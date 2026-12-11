'use strict';
/**
 * Client du portail (VPS -> Cloudflare). Le bot ne reçoit AUCUNE connexion entrante :
 *  - il POUSSE ses événements (file persistante `outbox` + stats « dirty »), HTTPS + HMAC ;
 *  - il VIENT CHERCHER les actions demandées depuis le site (polling) ;
 *  - il demande au portail si un staff est connecté (kick/mute/ban/rankup).
 */
const crypto = require('crypto');
const cfg = require('./config');
const { db } = require('./db');

const enabled = () => cfg.portalConfigured();

async function signedFetch(method, pathWithQuery, body, timeoutMs = 8000) {
    const raw = body === undefined ? '' : JSON.stringify(body);
    const ts = Date.now();
    const nonce = crypto.randomUUID();
    const bodyHash = crypto.createHash('sha256').update(raw).digest('hex');
    const signature = crypto.createHmac('sha256', cfg.SECRET).update(`${ts}.${nonce}.${method}.${pathWithQuery}.${bodyHash}`).digest('hex');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(cfg.PORTAL_URL + pathWithQuery, {
            method,
            body: raw || undefined,
            signal: controller.signal,
            headers: { 'content-type': 'application/json', 'x-blz-ts': String(ts), 'x-blz-nonce': nonce, 'x-blz-sig': signature },
        });
        const text = await response.text();
        let data = null;
        try { data = JSON.parse(text); } catch { /* corps non JSON */ }
        return { ok: response.ok, status: response.status, data };
    } finally {
        clearTimeout(timer);
    }
}

// ---------- Événements sortants ----------
const insertOutbox = db.prepare('INSERT INTO outbox (payload, created_at) VALUES (?, ?)');
function enqueue(event) {
    if (!enabled()) return;
    insertOutbox.run(JSON.stringify(event), Date.now());
}

const selOutbox = db.prepare('SELECT id, payload FROM outbox ORDER BY id LIMIT 150');
const delOutbox = db.prepare('DELETE FROM outbox WHERE id = ?');
const dirtyMsg = db.prepare('SELECT user_id, bucket, count FROM stat_messages WHERE dirty = 1 LIMIT 200');
const cleanMsg = db.prepare('UPDATE stat_messages SET dirty = 0 WHERE user_id = ? AND bucket = ? AND count = ?');
const dirtyVoice = db.prepare('SELECT user_id, bucket, seconds FROM stat_voice WHERE dirty = 1 LIMIT 200');
const cleanVoice = db.prepare('UPDATE stat_voice SET dirty = 0 WHERE user_id = ? AND bucket = ? AND seconds = ?');
const dirtyAct = db.prepare('SELECT ticket_id, user_id, handled_at, interacted_at, public_messages, thread_messages FROM ticket_act WHERE dirty = 1 LIMIT 100');
const cleanAct = db.prepare('UPDATE ticket_act SET dirty = 0 WHERE ticket_id = ? AND user_id = ? AND public_messages = ? AND thread_messages = ?');

let flushing = false;
let lastError = 0;

/** Envoie un lot ; renvoie true s'il reste potentiellement des données (pour enchaîner). */
async function flush() {
    if (!enabled() || flushing) return false;
    flushing = true;
    try {
        const outbox = selOutbox.all();
        const msgs = dirtyMsg.all();
        const voice = dirtyVoice.all();
        const acts = dirtyAct.all();
        if (!outbox.length && !msgs.length && !voice.length && !acts.length) return false;

        const events = outbox.map((r) => JSON.parse(r.payload));
        if (msgs.length) events.push({ type: 'stats.messages', rows: msgs.map((r) => ({ userId: r.user_id, bucket: r.bucket, count: r.count })) });
        if (voice.length) events.push({ type: 'stats.voice', rows: voice.map((r) => ({ userId: r.user_id, bucket: r.bucket, seconds: r.seconds })) });
        for (const a of acts) {
            events.push({ type: 'ticket.activity', ticketId: a.ticket_id, userId: a.user_id, handledAt: a.handled_at, interactedAt: a.interacted_at, publicMessages: a.public_messages, threadMessages: a.thread_messages });
        }

        const result = await signedFetch('POST', '/api/bot/ingest', { events });
        if (!result.ok) throw new Error(`HTTP ${result.status} ${result.data?.error || ''}`);

        db.transaction(() => {
            for (const r of outbox) delOutbox.run(r.id);
            for (const r of msgs) cleanMsg.run(r.user_id, r.bucket, r.count);
            for (const r of voice) cleanVoice.run(r.user_id, r.bucket, r.seconds);
            for (const a of acts) cleanAct.run(a.ticket_id, a.user_id, a.public_messages, a.thread_messages);
        })();
        return outbox.length >= 150 || msgs.length >= 200 || voice.length >= 200 || acts.length >= 100;
    } catch (error) {
        if (Date.now() - lastError > 60_000) {
            lastError = Date.now();
            console.warn('[StaffPortal] Envoi vers le portail impossible (réessai automatique) :', error.message || error);
        }
        return false;
    } finally {
        flushing = false;
    }
}

// ---------- Session « connecté au portail » ----------
const sessionCache = new Map(); // userId -> { connected, until }
/** @returns {Promise<boolean|null>} true/false, ou null si le portail est injoignable */
async function isConnected(userId) {
    if (!enabled()) return true;
    const cached = sessionCache.get(userId);
    if (cached && cached.until > Date.now()) return cached.connected;
    try {
        const result = await signedFetch('GET', `/api/bot/session?userId=${encodeURIComponent(userId)}`, undefined, 2500);
        if (!result.ok) return null;
        const connected = Boolean(result.data?.connected);
        sessionCache.set(userId, { connected, until: Date.now() + (connected ? 15_000 : 4_000) });
        return connected;
    } catch {
        return null;
    }
}

// ---------- Actions Portail -> Bot ----------
async function claimActions() {
    const result = await signedFetch('POST', '/api/bot/actions/claim', {});
    return result.ok ? result.data?.actions || [] : [];
}
async function reportAction(id, ok, message) {
    await signedFetch('POST', '/api/bot/actions/result', { id, ok, message: String(message || '').slice(0, 300) });
}

function start() {
    if (!enabled()) return;
    const loop = async () => {
        let more = true;
        for (let i = 0; i < 10 && more; i++) more = await flush();
    };
    setInterval(() => loop().catch(() => {}), cfg.FLUSH_INTERVAL_MS).unref?.();
}

module.exports = { enabled, enqueue, flush, isConnected, claimActions, reportAction, start, signedFetch };
