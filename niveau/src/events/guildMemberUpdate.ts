// DESTINATION: niveau/src/events/guildMemberUpdate.ts
import { Events, GuildMember, PartialGuildMember } from 'discord.js';
import { handleMemberUpdate } from '../services/vip-role';
import logger = require('../utils/logger');

export const name = Events.GuildMemberUpdate;
export const once = false;

/** Un booster qui arrête de booster perd son rôle VIP. */
export async function execute(_old: GuildMember | PartialGuildMember, member: GuildMember): Promise<void> {
    await handleMemberUpdate(member).catch((e: Error) => logger.warn(`[vip-role] guildMemberUpdate : ${e.message}`));
}