// DESTINATION: niveau/src/events/messageReactionAdd.ts
import { Events, MessageReaction, PartialMessageReaction, PartialUser, User } from 'discord.js';
import { handleReaction, isTrackedGuild } from '../services/activity';
import { isInsiderMode, isInsiderUserAllowed } from '../utils/insider-access';

export const name = Events.MessageReactionAdd;
export const once = false;

export async function execute(reaction: MessageReaction | PartialMessageReaction, user: User | PartialUser): Promise<void> {
    if (user.bot) return;
    if (isInsiderMode() && !isInsiderUserAllowed(user.id)) return;
    const message = reaction.message;
    if (!message.guildId || !isTrackedGuild(reaction.client, message.guildId)) return;
    handleReaction(user.id, message.id, message.channelId);
}
