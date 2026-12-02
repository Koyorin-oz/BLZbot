// DESTINATION: niveau/src/services/roles.ts
import type { Client, Guild, GuildMember, Role } from 'discord.js';
import { RANKS } from '../config/ranks';
import logger = require('../utils/logger');
import { getSlashDeployGuildIds } from '../../../blzbot-env';
import db from '../database/database';
import { getSetting } from './settings';

/** Guildes sur lesquelles le bot applique les rôles de rang / de Noël. */
export function targetGuildIds(client: Client): string[] {
    const ids = getSlashDeployGuildIds() as string[];
    return ids.length ? ids : [...client.guilds.cache.keys()];
}

export async function findOrCreateRole(guild: Guild, name: string, color?: string): Promise<import('discord.js').Role | null> {
    const existing = guild.roles.cache.find((r) => r.name === name) ?? (await guild.roles.fetch()).find((r) => r.name === name);
    if (existing) return existing;
    try {
        return await guild.roles.create({ name, color: (color as `#${string}`) ?? undefined, reason: 'BLZbot – rôle automatique' });
    } catch (e) {
        logger.warn(`[roles] création du rôle « ${name} » impossible : ${(e as Error).message}`);
        return null;
    }
}

const rankRoleIds = (): Set<string> => new Set(RANKS.flatMap((rank) => rank.roleId ? [rank.roleId] : []));

/** Applique la préférence de rôle de rang et retire les rôles configurés obsolètes. */
export async function syncRankRole(member: GuildMember, rankIndex: number, roleCache?: Map<string, Role | null>): Promise<void> {
    try {
        const guild = member.guild;
        const rank = RANKS[rankIndex];
        if (!rank) {
            logger.warn(`[roles] rang invalide ${rankIndex} pour ${member.id}`);
            return;
        }
        const showRole = getSetting(member.id, 'show_rank_role');
        const roleId = showRole ? rank.roleId : null;
        const target = roleId
            ? roleCache?.has(roleId)
                ? roleCache.get(roleId) ?? null
                : guild.roles.cache.get(roleId) ?? await guild.roles.fetch(roleId).catch(() => null)
            : null;
        if (roleId && !target) logger.warn(`[roles] rôle configuré ${rank.name} (${roleId}) introuvable sur ${guild.name}`);
        const ids = rankRoleIds();
        const toRemove = member.roles.cache.filter((r) => ids.has(r.id) && r.id !== target?.id);
        if (toRemove.size) await member.roles.remove(toRemove, 'Changement de rang');
        if (target && !member.roles.cache.has(target.id)) await member.roles.add(target, 'Changement de rang');
    } catch (e) {
        logger.warn(`[roles] sync rang impossible pour ${member.id} : ${(e as Error).message}`);
    }
}

/** Réconcilie le rang actuel d'un membre sur tous les serveurs configurés. */
export async function syncUserRankRoles(client: Client, userId: string): Promise<void> {
    const user = db.prepare('SELECT rank_index FROM users WHERE id = ?').get(userId) as { rank_index: number } | undefined;
    if (!user) {
        logger.warn(`[roles] utilisateur ${userId} introuvable pour la synchronisation du rang`);
        return;
    }

    for (const guildId of targetGuildIds(client)) {
        let guild = client.guilds.cache.get(guildId);
        if (!guild) {
            try {
                guild = await client.guilds.fetch(guildId);
            } catch (error) {
                logger.warn(`[roles] serveur ${guildId} inaccessible pendant la synchronisation : ${(error as Error).message}`);
                continue;
            }
        }
        const currentGuild = guild;
        const member = await currentGuild.members.fetch(userId).catch((error) => {
            logger.warn(`[roles] membre ${userId} inaccessible sur ${currentGuild.name} : ${(error as Error).message}`);
            return null;
        });
        if (member) await syncRankRole(member, user.rank_index);
    }
}

/** Vérifie les IDs configurés et réconcilie les rôles de tous les membres au démarrage. */
export async function syncRankRolesOnStartup(client: Client): Promise<void> {
    const rows = db.prepare('SELECT id, rank_index FROM users').all() as Array<{ id: string; rank_index: number }>;
    const rankByUser = new Map(rows.map((row) => [row.id, row.rank_index]));

    for (const guildId of targetGuildIds(client)) {
        let guild = client.guilds.cache.get(guildId);
        if (!guild) {
            try {
                guild = await client.guilds.fetch(guildId);
            } catch (error) {
                logger.warn(`[roles] serveur ${guildId} inaccessible au démarrage : ${(error as Error).message}`);
                continue;
            }
        }

        const roles = new Map<string, Role | null>();
        for (const rank of RANKS) {
            if (!rank.roleId) continue;
            const role = guild.roles.cache.get(rank.roleId) ?? await guild.roles.fetch(rank.roleId).catch(() => null);
            roles.set(rank.roleId, role);
            if (!role) logger.warn(`[roles] rôle ${rank.name} (${rank.roleId}) absent sur ${guild.name}`);
        }

        let members;
        let allMembersFetched = true;
        try {
            members = await guild.members.fetch();
        } catch (error) {
            logger.warn(`[roles] membres de ${guild.name} non récupérés : ${(error as Error).message}`);
            members = guild.members.cache;
            allMembersFetched = false;
        }
        if (!allMembersFetched) {
            for (const userId of rankByUser.keys()) {
                if (members.has(userId)) continue;
                try {
                    const member = await guild.members.fetch(userId);
                    members.set(member.id, member);
                } catch {
                    // Les utilisateurs enregistrés qui ne sont pas dans ce serveur n'ont rien à synchroniser.
                }
            }
        }

        for (const member of members.values()) {
            await syncRankRole(member, rankByUser.get(member.id) ?? 0, roles);
        }
        logger.info(`[roles] rangs synchronisés sur ${guild.name} (${members.size} membres)`);
    }
}

export async function giveRoleByName(client: Client, userId: string, roleName: string): Promise<boolean> {
    let given = false;
    for (const gid of targetGuildIds(client)) {
        const guild = client.guilds.cache.get(gid);
        const member = await guild?.members.fetch(userId).catch(() => null);
        if (!guild || !member) continue;
        const role = await findOrCreateRole(guild, roleName);
        if (role && !member.roles.cache.has(role.id)) await member.roles.add(role, 'Event Noël').catch(() => null);
        if (role) given = true;
    }
    return given;
}

export async function hasRoleByName(client: Client, userId: string, roleName: string): Promise<boolean> {
    for (const gid of targetGuildIds(client)) {
        const member = await client.guilds.cache.get(gid)?.members.fetch(userId).catch(() => null);
        if (member?.roles.cache.some((r) => r.name === roleName)) return true;
    }
    return false;
}
