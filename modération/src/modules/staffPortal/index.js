'use strict';
/**
 * BLZ Staff Portal — point d'entrée côté bot.
 * Usage : require('./src/modules/staffPortal').init(client, { dbManager }) au clientReady.
 */
const CONFIG = require('../../config');
const cfg = require('./config');
const { kvGet, kvSet } = require('./db');
const portal = require('./portalClient');
const ranks = require('./ranks');
const gate = require('./gate');
const sanctions = require('./sanctions');
const stats = require('./stats');
const actions = require('./actions');
const roleGuard = require('./roleGuard');
const staffPermissions = require('../staffPermissions');

const kv = { get: kvGet, set: kvSet };
const log = (...a) => console.log('[StaffPortal]', ...a);
const warn = (...a) => console.warn('[StaffPortal]', ...a);
let started = false;

/**
 * Trouve le serveur d'équipe. Ordre : STAFF_GUILD_ID → serveur qui CONTIENT les rôles d'équipe
 * configurés → GUILD_ID (.env) → MAIN_GUILD_ID (config.js).
 */
async function resolveGuild(client) {
    const candidates = [];
    const push = (id, source) => { if (id && !candidates.some((c) => c.id === String(id))) candidates.push({ id: String(id), source }); };
    push(process.env.STAFF_GUILD_ID, 'STAFF_GUILD_ID');
    const ladder = ranks.ladderRoleIds();
    let best = null;
    for (const g of client.guilds.cache.values()) {
        const n = ladder.filter((id) => g.roles?.cache?.has(id)).length;
        if (n && (!best || n > best.n)) best = { g, n };
    }
    if (best) push(best.g.id, `détection automatique (${best.n}/${ladder.length} rôles d'équipe trouvés)`);
    push(process.env.GUILD_ID, 'GUILD_ID');
    push(CONFIG.MAIN_GUILD_ID, 'MAIN_GUILD_ID');

    for (const c of candidates) {
        const guild = client.guilds.cache.get(c.id) || await client.guilds.fetch(c.id).catch(() => null);
        if (guild) return { guild, source: c.source };
        warn(`Le bot n'a pas accès au serveur ${c.id} (${c.source}).`);
    }
    return null;
}

/** Vérifie la configuration et dit clairement ce qui cloche. */
function diagnose(guild) {
    let problems = 0;
    for (const rank of cfg.LADDER) {
        const id = cfg.roleId(rank);
        if (!id) { warn(`✗ ${rank.env} est vide.`); problems++; }
        else if (!guild.roles.cache.has(id)) { warn(`✗ Rôle « ${rank.label} » (${id}) introuvable sur « ${guild.name} ». Mauvais ID ou mauvais serveur ?`); problems++; }
    }
    if (cfg.GENERIC_STAFF_ROLE_ID && !guild.roles.cache.has(cfg.GENERIC_STAFF_ROLE_ID)) {
        warn(`✗ Rôle « Staff » (${cfg.GENERIC_STAFF_ROLE_ID}) introuvable sur « ${guild.name} » (STAFF_ROLE_GENERIC).`); problems++;
    }
    const me = guild.members.me;
    if (me?.roles?.highest) {
        for (const id of [...ranks.ladderRoleIds(), cfg.GENERIC_STAFF_ROLE_ID].filter(Boolean)) {
            const role = guild.roles.cache.get(id);
            if (role && role.position >= me.roles.highest.position) { warn(`✗ Le rôle du bot est EN DESSOUS de « ${role.name} » : Discord refusera de le gérer.`); problems++; }
        }
        if (me.permissions && !me.permissions.has('ManageRoles')) { warn('✗ Le bot n’a pas la permission « Gérer les rôles ».'); problems++; }
    }
    if (!portal.enabled()) {
        warn(!cfg.PORTAL_URL ? '✗ STAFF_PORTAL_URL est vide.' : cfg.SECRET.length < 32 ? '✗ STAFF_PORTAL_SECRET fait moins de 32 caractères.' : '✗ Portail non configuré.');
        problems++;
    }
    return problems;
}

/** Charge les membres, importe la référence, arme le guard. Réessaie tant que Discord ne répond pas. */
async function startRoleSystem(guild, logToChannel, attempt = 1, permissionRoles = null) {
    try {
        const members = await guild.members.fetch({ time: 180_000 });
        await permissionRoles?.syncMembers(members);
        await ranks.importBaselineIfNeeded(guild, kv, members);
        const fixed = await ranks.reconcileAll(guild, members);
        if (fixed) log(`${fixed} membre(s) remis en conformité au démarrage.`);
        if (ranks.isArmed()) {
            log('Role guard ACTIF : tout ajout/retrait manuel de rôle d’équipe sera annulé.');
            setInterval(() => ranks.reconcileWatched(guild).catch(() => {}), 60_000).unref?.();
        }
        if (portal.enabled()) setInterval(() => ranks.syncAllStaff(guild), 120_000).unref?.();
    } catch (error) {
        const wait = Math.min(300, 30 * attempt);
        warn(`Chargement des membres impossible (${error.message || error}). Role guard NON actif, nouvel essai dans ${wait}s.`);
        setTimeout(() => startRoleSystem(guild, logToChannel, attempt + 1, permissionRoles), wait * 1000).unref?.();
    }
}

async function init(client, { dbManager }) {
    if (started) return;
    started = true;
    sanctions.install(client, dbManager);

    const resolved = await resolveGuild(client);
    if (!resolved) {
        const list = [...client.guilds.cache.values()].map((g) => `${g.name} (${g.id})`).join(', ') || 'aucun';
        console.error(`[StaffPortal] Aucun serveur d'équipe accessible. Serveurs du bot : ${list}. Renseigne STAFF_GUILD_ID dans le .env du bot.`);
        return;
    }
    const { guild, source } = resolved;
    cfg.GUILD_ID = guild.id; // tous les modules lisent cfg.GUILD_ID à l'exécution
    log(`Serveur d'équipe : « ${guild.name} » (${guild.id}) via ${source}. → Le portail doit avoir GUILD_ID=${guild.id}.`);

    const problems = diagnose(guild);
    log(problems ? `${problems} problème(s) de configuration détecté(s) (voir ci-dessus).` : 'Configuration OK.');
    const permissionRoles = await staffPermissions.install(client, guild);

    const logToChannel = (content) => {
        const channel = guild.channels.cache.get(CONFIG.LOGS_CHANNEL_ID);
        channel?.send?.({ content, allowedMentions: { parse: [] } }).catch(() => {});
    };

    if (cfg.ladderConfigured()) {
        roleGuard.install(client, logToChannel); // les listeners restent inactifs tant que le guard n'est pas armé
        await startRoleSystem(guild, logToChannel, 1, permissionRoles);
    } else {
        warn('STAFF_ROLE_* incomplets : gestion des rôles et role guard désactivés.');
    }

    if (portal.enabled()) {
        stats.install(client);
        await stats.bootstrap(client, kv).catch((e) => warn('Stats bootstrap:', e.message));
        await sanctions.backfillOnce(kv).catch((e) => warn('Historique sanctions:', e.message));
        portal.start();
        actions.start(client);
        log(`Synchronisation avec le portail ${cfg.PORTAL_URL} démarrée.`);
    }
}

module.exports = { init, gate, ranks, sanctions, portal, config: cfg };