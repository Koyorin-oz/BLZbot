'use strict';
/**
 * BLZ Staff Portal — configuration côté bot.
 * Tout se règle dans le .env (voir doc/STAFF-PORTAL.md).
 */
const CONFIG = require('../../config');

/** Échelle complète, du plus bas au plus haut. Les 3 premiers = staff, le reste = admin. */
const LADDER = [
    { key: 'employe_test', level: 1, label: 'Employé test', tier: 'STAFF', env: 'STAFF_ROLE_EMPLOYE_TEST' },
    { key: 'employe', level: 2, label: 'Employé', tier: 'STAFF', env: 'STAFF_ROLE_EMPLOYE' },
    { key: 'superviseur', level: 3, label: 'Superviseur', tier: 'STAFF', env: 'STAFF_ROLE_SUPERVISEUR' },
    { key: 'developpeur', level: 4, label: 'Développeur', tier: 'ADMIN', env: 'STAFF_ROLE_DEVELOPPEUR' },
    { key: 'administrateur', level: 5, label: 'Administrateur', tier: 'ADMIN', env: 'STAFF_ROLE_ADMINISTRATEUR' },
    { key: 'fondateur', level: 6, label: 'Fondateur', tier: 'ADMIN', env: 'STAFF_ROLE_FONDATEUR' },
    { key: 'second_dictateur', level: 7, label: 'Second Dictateur', tier: 'ADMIN', env: 'STAFF_ROLE_SECOND_DICTATEUR' },
    { key: 'dictateur', level: 8, label: 'Dictateur', tier: 'ADMIN', env: 'STAFF_ROLE_DICTATEUR' },
];

const flag = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

const settings = {
    LADDER,
    PORTAL_URL: String(process.env.STAFF_PORTAL_URL || '').replace(/\/+$/, ''),
    SECRET: String(process.env.STAFF_PORTAL_SECRET || ''),
    /** Résolu au démarrage (voir index.js → resolveGuild) : STAFF_GUILD_ID, sinon le serveur qui contient les rôles d'équipe, sinon GUILD_ID, sinon MAIN_GUILD_ID. */
    GUILD_ID: process.env.STAFF_GUILD_ID || process.env.GUILD_ID || CONFIG.MAIN_GUILD_ID,
    /** Rôle Discord « Staff » : ajouté/retiré automatiquement dès qu'on a ≥ 1 rôle de l'échelle. */
    GENERIC_STAFF_ROLE_ID: process.env.STAFF_ROLE_GENERIC || CONFIG.STAFF_ROLE_ID,
    SANCTION_CHANNEL_ID: CONFIG.STAFF_WARN_CHANNEL_ID,
    FLUSH_INTERVAL_MS: Number(process.env.STAFF_PORTAL_FLUSH_MS || 5000),
    POLL_INTERVAL_MS: Number(process.env.STAFF_PORTAL_POLL_MS || 5000),
    /** true = si le portail est injoignable, les actions importantes restent autorisées. */
    GATE_FAIL_OPEN: flag(process.env.STAFF_PORTAL_GATE_FAIL_OPEN, false),
    /** true = les propriétaires du bot (BOT_OWNER_IDS) ne sont pas soumis à la connexion au portail. */
    GATE_OWNER_BYPASS: flag(process.env.STAFF_PORTAL_GATE_OWNER_BYPASS, false),
    /** true = ne pas annuler les ajouts manuels de rôles (mode observation). */
    ROLE_GUARD_DRY_RUN: flag(process.env.STAFF_ROLE_GUARD_DRY_RUN, false),
};

settings.roleId = (rank) => String(process.env[rank.env] || '').trim();
settings.ladderConfigured = () => LADDER.every((r) => settings.roleId(r));
settings.portalConfigured = () => Boolean(settings.PORTAL_URL && settings.SECRET.length >= 32);
settings.byKey = (key) => LADDER.find((r) => r.key === key) || null;

module.exports = settings;