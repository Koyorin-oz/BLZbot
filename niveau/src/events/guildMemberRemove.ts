// DESTINATION: niveau/src/events/guildMemberRemove.ts
import { Events, GuildMember, PartialGuildMember } from 'discord.js';
import { handleMemberLeft } from '../services/vip-role';
import logger = require('../utils/logger');

export const name = Events.GuildMemberRemove;
export const once = false;

/** Un membre qui quitte le serveur : son rôle VIP est supprimé. */
export async function execute(member: GuildMember | PartialGuildMember): Promise<void> {
    await handleMemberLeft(member.guild, member.id).catch((e: Error) => logger.warn(`[vip-role] guildMemberRemove : ${e.message}`));
}