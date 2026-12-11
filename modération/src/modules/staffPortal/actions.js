'use strict';
/** Exécute les actions demandées depuis le site (rank-up / dégradation depuis le panel). */
const cfg = require('./config');
const portal = require('./portalClient');
const ranks = require('./ranks');

let running = false;

async function handle(client, action) {
    if (action.kind !== 'SET_RANK') return { ok: false, message: `Action inconnue : ${action.kind}` };
    const guild = await client.guilds.fetch(cfg.GUILD_ID).catch(() => null);
    if (!guild) return { ok: false, message: 'Serveur introuvable.' };
    const rankKey = action.payload?.rankKey || null;
    const actor = ranks.actorInfo(action.requestedBy);
    const target = ranks.actorInfo(action.targetId);
    const check = ranks.canChange({
        actorLevel: actor.level, actorTier: actor.tier, actorId: action.requestedBy,
        targetId: action.targetId, targetLevel: target.level, newLevel: ranks.levelOf(rankKey),
    });
    // Le bot revalide TOUJOURS : un rôle a pu changer entre la demande et l'exécution.
    if (!check.ok) return { ok: false, message: check.error };
    return ranks.setRank(guild, action.targetId, rankKey, { actorId: action.requestedBy, source: 'portail' });
}

async function tick(client) {
    if (running) return;
    running = true;
    try {
        for (const action of await portal.claimActions()) {
            let result;
            try { result = await handle(client, action); } catch (e) { result = { ok: false, message: e.message || String(e) }; }
            await portal.reportAction(action.id, result.ok, result.message);
        }
    } catch (error) {
        /* portail injoignable : on réessaiera au prochain tour */
    } finally {
        running = false;
    }
}

function start(client) {
    if (!portal.enabled()) return;
    setInterval(() => tick(client), cfg.POLL_INTERVAL_MS).unref?.();
}

module.exports = { start };
