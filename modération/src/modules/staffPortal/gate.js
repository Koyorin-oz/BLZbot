'use strict';
/** Actions importantes (kick, mute, ban, rankup…) : il faut être connecté au portail. */
const cfg = require('./config');
const portal = require('./portalClient');
const ranks = require('./ranks');

let isBotOwner = () => false;
try { ({ isBotOwner } = require('../../utils/bot-owner')); } catch { /* optionnel */ }

/**
 * @returns {Promise<null | { content: string, flags: number }>} null = autorisé
 */
async function denyUnlessConnected(interaction) {
    const userId = interaction.user?.id || interaction.member?.id;
    // Les propriétaires du bot ne sont exemptés que si STAFF_PORTAL_GATE_OWNER_BYPASS=true.
    if (cfg.GATE_OWNER_BYPASS && isBotOwner(userId)) return null;
    if (!portal.enabled()) {
        // Portail mal configuré : on ne laisse PAS passer en silence (sauf STAFF_PORTAL_GATE_FAIL_OPEN=true).
        if (cfg.GATE_FAIL_OPEN) return null;
        console.warn('[StaffPortal] Action bloquée : STAFF_PORTAL_URL / STAFF_PORTAL_SECRET (≥ 32 caractères) non configurés.');
        return { content: '⚠️ Le portail staff n’est pas configuré côté bot (STAFF_PORTAL_URL / STAFF_PORTAL_SECRET). Action bloquée par sécurité.', flags: 64 };
    }
    const connected = await portal.isConnected(userId);
    if (connected === true) return null;
    if (connected === null) {
        if (cfg.GATE_FAIL_OPEN) return null;
        return { content: '⚠️ Le portail staff est injoignable : impossible de vérifier ta connexion. Réessaie dans un instant.', flags: 64 };
    }
    return {
        content: `🔒 Cette action de modération nécessite d’être **connecté au BLZ Staff Portal**.\nConnecte-toi ici : ${cfg.PORTAL_URL}/login`,
        flags: 64,
    };
}

module.exports = { denyUnlessConnected, isStaffId: ranks.isStaffId };