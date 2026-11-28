// DESTINATION: niveau/src/services/roles.ts
import type { Client, Guild, GuildMember } from 'discord.js';
import { RANKS } from '../config/ranks';
import logger = require('../utils/logger');
import { getSlashDeployGuildIds } from '../../../blzbot-env';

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

/** Donne le rôle du rang courant et retire les autres rôles de rang. */
export async function syncRankRole(member: GuildMember, rankIndex: number): Promise<void> {
    try {
        const guild = member.guild;
        const target = await findOrCreateRole(guild, RANKS[rankIndex].name, RANKS[rankIndex].color);
        const rankNames = new Set(RANKS.map((r) => r.name));
        const toRemove = member.roles.cache.filter((r) => rankNames.has(r.name) && r.id !== target?.id);
        if (toRemove.size) await member.roles.remove(toRemove, 'Changement de rang');
        if (target && !member.roles.cache.has(target.id)) await member.roles.add(target, 'Changement de rang');
    } catch (e) {
        logger.warn(`[roles] sync rang impossible pour ${member.id} : ${(e as Error).message}`);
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
