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

const kv = { get: kvGet, set: kvSet };
let started = false;

async function init(client, { dbManager }) {
    if (started) return;
    started = true;
    sanctions.install(client, dbManager);

    const guild = await client.guilds.fetch(cfg.GUILD_ID).catch(() => null);
    if (!guild) { console.error('[StaffPortal] Serveur introuvable (STAFF_GUILD_ID / MAIN_GUILD_ID).'); return; }

    const logToChannel = (content) => {
        const channel = guild.channels.cache.get(CONFIG.LOGS_CHANNEL_ID);
        channel?.send?.({ content, allowedMentions: { parse: [] } }).catch(() => {});
    };

    if (cfg.ladderConfigured()) {
        const members = await guild.members.fetch();
        await ranks.importBaselineIfNeeded(guild, kv, members);
        roleGuard.install(client, logToChannel);
        const fixed = await ranks.reconcileAll(guild, members);
        if (fixed) console.log(`[StaffPortal] ${fixed} membre(s) remis en conformité au démarrage.`);
    } else {
        console.warn('[StaffPortal] STAFF_ROLE_* incomplets : gestion des rôles et role guard désactivés.');
    }

    if (portal.enabled()) {
        stats.install(client);
        await stats.bootstrap(client, kv);
        await sanctions.backfillOnce(kv);
        portal.start();
        actions.start(client);
        console.log(`[StaffPortal] Connecté au portail ${cfg.PORTAL_URL}`);
    } else {
        console.warn('[StaffPortal] STAFF_PORTAL_URL / STAFF_PORTAL_SECRET manquants : synchronisation portail et blocage « connecté » désactivés.');
    }
}

module.exports = { init, gate, ranks, sanctions, portal, config: cfg };
