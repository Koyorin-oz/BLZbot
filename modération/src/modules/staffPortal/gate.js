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
    if (!portal.enabled()) return null; // portail non configuré : aucune contrainte
    const userId = interaction.user?.id || interaction.member?.id;
    if (isBotOwner(userId)) return null;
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
