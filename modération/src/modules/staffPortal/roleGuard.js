'use strict';
/** Interdit les ajouts / retraits MANUELS des rôles staff/admin : le bot rétablit l'état voulu. */
const cfg = require('./config');
const ranks = require('./ranks');
const portal = require('./portalClient');

function install(client, logToChannel) {
    client.on('guildMemberUpdate', async (oldMember, newMember) => {
        try {
            if (newMember.guild.id !== cfg.GUILD_ID || ranks.isBusy(newMember.id)) return;
            const result = await ranks.reconcileMember(newMember);
            if (result?.dryRun) {
                console.warn(`[StaffPortal][dry-run] Modification manuelle des rôles staff de ${newMember.user.tag} (non annulée).`);
            } else if (result?.changed) {
                console.warn(`[StaffPortal] Modification manuelle annulée pour ${newMember.user.tag}.`);
                logToChannel?.(`🔒 Modification **manuelle** des rôles staff de <@${newMember.id}> annulée — utilise \`/rankup\` ou le portail.`);
            }
        } catch (error) {
            console.error('[StaffPortal] roleGuard:', error.message || error);
        }
    });

    client.on('guildMemberRemove', (member) => {
        if (member.guild.id !== cfg.GUILD_ID) return;
        if (ranks.isStaffId(member.id)) {
            ranks.removeState(member.id);
            portal.enqueue({ type: 'member.left', id: member.id });
        }
    });
}

module.exports = { install };
