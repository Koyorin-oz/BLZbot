'use strict';
/**
 * Échelle des rôles staff/admin. Le bot est la SEULE source de modification des rôles :
 * l'état voulu est stocké dans `staff_ranks`, et tout écart manuel est annulé par le role guard.
 */
const cfg = require('./config');
const { db } = require('./db');
const portal = require('./portalClient');

const getState = db.prepare('SELECT rank_key FROM staff_ranks WHERE user_id = ?');
const putState = db.prepare('INSERT INTO staff_ranks (user_id, rank_key, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET rank_key = excluded.rank_key, updated_at = excluded.updated_at, updated_by = excluded.updated_by');
const delState = db.prepare('DELETE FROM staff_ranks WHERE user_id = ?');
const allStates = db.prepare('SELECT user_id, rank_key FROM staff_ranks');

const busy = new Set(); // membres en cours de modification par le bot

/**
 * Le guard n'agit QUE quand l'état de référence est fiable (import initial réussi). Sinon il retirerait
 * des rôles à des gens légitimes.
 */
let armed = false;
const arm = () => { armed = true; };

/** Rôle « Staff » géré seulement s'il existe vraiment sur le serveur (sinon Discord refuse tout changement). */
const genericRoleId = (guild) => (cfg.GENERIC_STAFF_ROLE_ID && guild?.roles?.cache?.has(cfg.GENERIC_STAFF_ROLE_ID) ? cfg.GENERIC_STAFF_ROLE_ID : null);
const ladderRoleIds = () => cfg.LADDER.map((r) => cfg.roleId(r)).filter(Boolean);
const levelOf = (key) => cfg.byKey(key)?.level || 0;
const tierOf = (key) => cfg.byKey(key)?.tier || 'NONE';

/** Rang voulu (état du bot) pour un membre. */
const stateRank = (userId) => getState.get(String(userId))?.rank_key || null;
const isStaffId = (userId) => Boolean(stateRank(userId));

/** Rang le plus haut effectivement porté d'après les rôles Discord (sert à l'import initial). */
function rankFromRoles(member) {
    let best = null;
    for (const rank of cfg.LADDER) {
        const id = cfg.roleId(rank);
        if (id && member.roles.cache.has(id) && (!best || rank.level > best.level)) best = rank;
    }
    return best?.key || null;
}

/** Règles identiques à celles du portail (lib/roles.ts → canChangeRank). */
function canChange({ actorLevel, actorTier, actorId, targetId, targetLevel, newLevel }) {
    if (actorTier !== 'ADMIN') return { ok: false, error: 'Seuls les administrateurs peuvent modifier les rôles.' };
    if (actorId === targetId) return { ok: false, error: 'Tu ne peux pas modifier ton propre rôle.' };
    if (newLevel === targetLevel) return { ok: false, error: 'Cette personne a déjà ce rôle.' };
    if (targetLevel >= actorLevel) return { ok: false, error: 'Tu ne peux pas modifier quelqu’un de ton niveau ou au-dessus.' };
    if (newLevel >= actorLevel) return { ok: false, error: 'Tu ne peux pas attribuer un rôle égal ou supérieur au tien.' };
    return { ok: true };
}

function actorInfo(userId) {
    const key = stateRank(userId);
    return { key, level: levelOf(key), tier: tierOf(key) };
}

/** Rôles du membre utiles au portail (échelle + rôle Staff). */
function relevantRoleIds(member) {
    const keep = new Set([...ladderRoleIds(), cfg.GENERIC_STAFF_ROLE_ID].filter(Boolean));
    return [...member.roles.cache.keys()].filter((id) => keep.has(id));
}

function syncMember(member) {
    portal.enqueue({
        type: 'member.sync',
        id: member.id,
        username: member.user.username,
        globalName: member.user.globalName || member.displayName || member.user.username,
        avatar: member.user.displayAvatarURL({ extension: 'png', size: 128 }),
        roleIds: relevantRoleIds(member),
        inGuild: true,
    });
}

/** Aligne les rôles Discord du membre sur l'état voulu (rôle d'échelle unique + rôle Staff auto). */
async function applyDesired(member, reason) {
    const desired = stateRank(member.id);
    const desiredId = desired ? cfg.roleId(cfg.byKey(desired)) : null;
    const wantGeneric = Boolean(desired);
    const toRemove = [];
    const toAdd = [];
    for (const id of ladderRoleIds()) {
        const has = member.roles.cache.has(id);
        if (id === desiredId && !has) toAdd.push(id);
        if (id !== desiredId && has) toRemove.push(id);
    }
    const genericId = genericRoleId(member.guild);
    if (genericId) {
        const has = member.roles.cache.has(genericId);
        if (wantGeneric && !has) toAdd.push(genericId);
        if (!wantGeneric && has) toRemove.push(genericId);
    }
    if (!toAdd.length && !toRemove.length) return { changed: false, toAdd, toRemove };
    if (toRemove.length) await member.roles.remove(toRemove, reason);
    if (toAdd.length) await member.roles.add(toAdd, reason);
    return { changed: true, toAdd, toRemove };
}

/**
 * Change le rang d'un membre. `rankKey = null` retire l'équipe.
 * Ne touche QUE aux rôles. Retourne { ok, message }.
 */
async function setRank(guild, targetId, rankKey, { actorId = null, source = 'bot' } = {}) {
    if (!cfg.ladderConfigured()) return { ok: false, message: 'Les IDs de rôles (STAFF_ROLE_*) ne sont pas tous configurés dans le .env du bot.' };
    if (rankKey && !cfg.byKey(rankKey)) return { ok: false, message: 'Rôle inconnu.' };
    const member = await guild.members.fetch(targetId).catch(() => null);
    if (!member) return { ok: false, message: 'Membre introuvable sur le serveur.' };
    if (member.user.bot) return { ok: false, message: 'Impossible de modifier un bot.' };

    const previous = stateRank(targetId);
    busy.add(targetId);
    try {
        if (rankKey) putState.run(targetId, rankKey, Date.now(), actorId);
        else delState.run(targetId);
        await applyDesired(member, `Rôle staff modifié via ${source}${actorId ? ` par ${actorId}` : ''}`);
    } catch (error) {
        // Retour arrière de l'état si Discord refuse (hiérarchie / permissions).
        if (previous) putState.run(targetId, previous, Date.now(), actorId);
        else delState.run(targetId);
        return { ok: false, message: `Discord a refusé la modification (${error.message || error}). Vérifie que le rôle du bot est AU-DESSUS des rôles d'équipe.` };
    } finally {
        busy.delete(targetId);
    }
    const fresh = await guild.members.fetch({ user: targetId, force: true }).catch(() => member);
    syncMember(fresh);
    const label = rankKey ? cfg.byKey(rankKey).label : 'aucun rôle';
    return { ok: true, message: `${fresh.user.tag} → ${label}`, previous, current: rankKey };
}

/** Annule toute modification manuelle des rôles d'équipe. */
async function reconcileMember(member, { dryRun = cfg.ROLE_GUARD_DRY_RUN } = {}) {
    if (!armed || !member || member.user?.bot || busy.has(member.id) || !cfg.ladderConfigured()) return null;
    const desired = stateRank(member.id);
    const desiredId = desired ? cfg.roleId(cfg.byKey(desired)) : null;
    const wrong = ladderRoleIds().some((id) => (id === desiredId) !== member.roles.cache.has(id))
        || (genericRoleId(member.guild) && Boolean(desired) !== member.roles.cache.has(genericRoleId(member.guild)));
    if (!wrong) return null;
    if (dryRun) return { dryRun: true };
    busy.add(member.id);
    try {
        const result = await applyDesired(member, 'Les rôles staff ne se modifient que via le bot / le portail');
        if (result.changed) syncMember(await member.guild.members.fetch({ user: member.id, force: true }).catch(() => member));
        return result;
    } finally {
        busy.delete(member.id);
    }
}

/**
 * Premier démarrage : on importe les rôles ACTUELS comme état de référence (sinon le guard
 * retirerait tout le monde). Ensuite, plus aucun ajout manuel n'est toléré.
 */
async function importBaselineIfNeeded(guild, kv, members = null) {
    if (kv.get('baseline_done') === '1') { arm(); return 0; }
    members = members || await guild.members.fetch();
    let n = 0;
    for (const member of members.values()) {
        const key = rankFromRoles(member);
        if (key && !member.user.bot) { putState.run(member.id, key, Date.now(), 'baseline'); n++; }
    }
    if (n === 0) {
        // Aucun membre d'équipe détecté : IDs de rôles faux ou mauvais serveur. On n'arme PAS le guard.
        console.warn('[StaffPortal] Import initial : 0 membre d’équipe trouvé → vérifie STAFF_ROLE_* et le serveur. Role guard NON activé.');
        return 0;
    }
    kv.set('baseline_done', '1');
    arm();
    console.log(`[StaffPortal] Import initial : ${n} membre(s) d'équipe reconnu(s).`);
    return n;
}

async function reconcileAll(guild, members = null) {
    members = members || await guild.members.fetch();
    let fixed = 0;
    for (const member of members.values()) {
        const result = await reconcileMember(member).catch((e) => { console.warn('[StaffPortal] reconcile:', e.message); return null; });
        if (result && !result.dryRun) fixed++;
        if (isStaffId(member.id)) syncMember(member);
    }
    // Les membres partis restent en base portail : on prévient pour ceux qui ont encore un état.
    for (const { user_id: id } of allStates.all()) {
        if (!members.has(id)) { delState.run(id); portal.enqueue({ type: 'member.left', id }); }
    }
    return fixed;
}

/** Filet de sécurité : revérifie les porteurs de rôles d'équipe (cache) même si un évènement Discord a été manqué. */
async function reconcileWatched(guild) {
    if (!armed) return 0;
    const seen = new Map();
    for (const id of [...ladderRoleIds(), cfg.GENERIC_STAFF_ROLE_ID].filter(Boolean)) {
        guild.roles.cache.get(id)?.members?.forEach((m) => seen.set(m.id, m));
    }
    for (const { user_id: id } of allStates.all()) {
        const m = guild.members.cache.get(id);
        if (m) seen.set(id, m);
    }
    let fixed = 0;
    for (const member of seen.values()) {
        const result = await reconcileMember(member).catch(() => null);
        if (result && !result.dryRun && result.changed) fixed++;
    }
    return fixed;
}

/** Renvoie l'état des membres d'équipe au portail (maintient la synchro « fraîche »). */
function syncAllStaff(guild) {
    let n = 0;
    for (const { user_id: id } of allStates.all()) {
        const m = guild.members.cache.get(id);
        if (m) { syncMember(m); n++; }
    }
    return n;
}

module.exports = {
    arm, reconcileWatched, syncAllStaff, isArmed: () => armed,
    ladderRoleIds, levelOf, tierOf, stateRank, isStaffId, rankFromRoles, canChange, actorInfo,
    syncMember, setRank, reconcileMember, reconcileAll, importBaselineIfNeeded,
    removeState: (id) => delState.run(String(id)),
    isBusy: (id) => busy.has(id),
};