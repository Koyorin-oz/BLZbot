'use strict';

const { Events, PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const cfg = require('./staffPortal/config');

const ELEVATED_FLAGS = [
    PermissionFlagsBits.BanMembers,
    PermissionFlagsBits.KickMembers,
    PermissionFlagsBits.ModerateMembers,
    PermissionFlagsBits.ManageGuild,
    PermissionFlagsBits.ManageRoles,
];
const ADMINISTRATOR = PermissionFlagsBits.Administrator;
const VIEW_CHANNEL = PermissionFlagsBits.ViewChannel;

function permissionPlan(bitfield) {
    const permissions = new PermissionsBitField(bitfield);
    if (permissions.has(ADMINISTRATOR)) return null;
    const connectedFlags = ELEVATED_FLAGS.filter((flag) => permissions.has(flag));

    return {
        display: new PermissionsBitField(permissions.bitfield).remove(...ELEVATED_FLAGS),
        connected: new PermissionsBitField(connectedFlags.reduce((combined, flag) => combined | flag, 0n)),
    };
}

function configuredRoleIds() {
    return cfg.LADDER.map((rank) => cfg.roleId(rank)).filter(Boolean);
}

async function install(client, guild) {
    const pairs = new Map();
    const adminRoleIds = cfg.LADDER
        .filter((rank) => rank.tier === 'ADMIN')
        .map((rank) => cfg.roleId(rank))
        .filter((id) => id && guild.roles.cache.has(id));

    async function ensurePermissionRole(role) {
        const plan = permissionPlan(role.permissions.bitfield);
        if (!plan) return null;

        if (role.permissions.bitfield !== plan.display.bitfield) {
            await role.edit({
                permissions: plan.display,
                reason: 'BLZbot — séparer les permissions staff connectées et déconnectées',
            });
        }

        let permissionRole = guild.roles.cache.get(pairs.get(role.id));
        if (!permissionRole) {
            permissionRole = guild.roles.cache.find(
                (candidate) => candidate.id !== role.id && candidate.name === `${role.name} perm`,
            );
        }

        if (!permissionRole) {
            permissionRole = await role.clone({
                name: `${role.name} perm`,
                permissions: plan.connected,
                reason: 'BLZbot — rôle de permissions staff connecté',
            });
        } else if (
            permissionRole.name !== `${role.name} perm` ||
            permissionRole.permissions.bitfield !== plan.connected.bitfield
        ) {
            await permissionRole.edit({
                name: `${role.name} perm`,
                permissions: plan.connected,
                reason: 'BLZbot — synchroniser le rôle de permissions staff connecté',
            });
        }

        pairs.set(role.id, permissionRole.id);
        return permissionRole;
    }

    async function syncMember(member) {
        if (!member || member.user?.bot || member.guild.id !== guild.id) return;
        const online = member.presence?.status != null && member.presence.status !== 'offline';
        const add = [];
        const remove = [];

        for (const [baseRoleId, permissionRoleId] of pairs) {
            const hasBaseRole = member.roles.cache.has(baseRoleId);
            const hasPermissionRole = member.roles.cache.has(permissionRoleId);
            if (hasBaseRole && online && !hasPermissionRole) add.push(permissionRoleId);
            if ((!hasBaseRole || !online) && hasPermissionRole) remove.push(permissionRoleId);
        }

        if (remove.length) {
            await member.roles.remove(remove, 'BLZbot — rôle de permissions staff hors connexion');
        }
        if (add.length) {
            await member.roles.add(add, 'BLZbot — rôle de permissions staff connecté');
        }
    }

    async function ensureAdminVisibility(channel) {
        if (channel.guild?.id !== guild.id || channel.isThread?.() || !channel.permissionOverwrites) return;

        const roleIds = adminRoleIds.filter((id) => guild.roles.cache.has(id));
        const changed = roleIds.some((id) => {
            const overwrite = channel.permissionOverwrites.cache.get(id);
            return !overwrite?.allow.has(VIEW_CHANNEL) || overwrite.deny.has(VIEW_CHANNEL);
        });
        if (!changed) return;

        const overwrites = [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
            id: overwrite.id,
            type: overwrite.type,
            allow: overwrite.allow,
            deny: overwrite.deny,
        }));

        for (const id of roleIds) {
            const index = overwrites.findIndex((overwrite) => overwrite.id === id);
            if (index === -1) {
                overwrites.push({ id, allow: [VIEW_CHANNEL], deny: [] });
                continue;
            }
            const current = overwrites[index];
            overwrites[index] = {
                ...current,
                allow: current.allow.add(VIEW_CHANNEL),
                deny: current.deny.remove(VIEW_CHANNEL),
            };
        }

        await channel.permissionOverwrites.set(overwrites, 'BLZbot — accès visible aux rôles admin');
    }

    for (const id of configuredRoleIds()) {
        const role = guild.roles.cache.get(id);
        if (!role) {
            console.warn(`[StaffPermissions] Rôle STAFF_ROLE_* introuvable sur ${guild.name} (${id}).`);
            continue;
        }
        try {
            await ensurePermissionRole(role);
        } catch (error) {
            console.error(`[StaffPermissions] Préparation de ${role.name} impossible:`, error.message || error);
        }
    }

    client.on(Events.GuildRoleUpdate, async (_oldRole, newRole) => {
        if (newRole.guild.id !== guild.id || !configuredRoleIds().includes(newRole.id)) return;
        try {
            const pair = await ensurePermissionRole(newRole);
            if (!pair) return;
            for (const member of newRole.members.values()) await syncMember(member);
        } catch (error) {
            console.error(`[StaffPermissions] Synchronisation de ${newRole.name} impossible:`, error.message || error);
        }
    });

    client.on(Events.GuildMemberUpdate, async (_oldMember, newMember) => {
        if (newMember.guild.id !== guild.id) return;
        try {
            await syncMember(newMember);
        } catch (error) {
            console.error(`[StaffPermissions] Rôles de ${newMember.user.tag} impossibles à synchroniser:`, error.message || error);
        }
    });

    client.on(Events.PresenceUpdate, async (_oldPresence, newPresence) => {
        if (newPresence.guild?.id !== guild.id || !newPresence.member) return;
        try {
            await syncMember(newPresence.member);
        } catch (error) {
            console.error(`[StaffPermissions] Présence de ${newPresence.user?.tag || newPresence.userId} impossible à synchroniser:`, error.message || error);
        }
    });

    const applyVisibility = async (channel) => {
        try {
            await ensureAdminVisibility(channel);
        } catch (error) {
            console.error(`[StaffPermissions] Visibilité admin impossible pour #${channel.name}:`, error.message || error);
        }
    };
    client.on(Events.ChannelCreate, applyVisibility);
    client.on(Events.ChannelUpdate, (_oldChannel, newChannel) => applyVisibility(newChannel));

    try {
        await guild.channels.fetch();
        for (const channel of guild.channels.cache.values()) await applyVisibility(channel);
    } catch (error) {
        console.error(`[StaffPermissions] Chargement des salons impossible sur ${guild.name}:`, error.message || error);
    }

    return {
        syncMembers: async (members) => {
            for (const member of members.values()) {
                try {
                    await syncMember(member);
                } catch (error) {
                    console.error(`[StaffPermissions] Rôles de ${member.user.tag} impossibles à synchroniser:`, error.message || error);
                }
            }
        },
    };
}

module.exports = { install, permissionPlan };
