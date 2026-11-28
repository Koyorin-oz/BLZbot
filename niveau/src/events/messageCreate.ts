// DESTINATION: niveau/src/events/messageCreate.ts
import { Client, Events, Message } from 'discord.js';
import { handleMessage } from '../services/activity';
import { isInsiderMode, isInsiderUserAllowed } from '../utils/insider-access';
import logger = require('../utils/logger');

export const name = Events.MessageCreate;
export const once = false;

export async function execute(message: Message, client: Client): Promise<void> {
    if (message.author.bot) return;
    // Mode Insider : seuls les utilisateurs autorisés gagnent / progressent.
    if (isInsiderMode() && !isInsiderUserAllowed(message.author.id)) return;
    try {
        await handleMessage(message, client);
    } catch (e) {
        logger.error(`[messageCreate] ${(e as Error).stack || e}`);
    }
}
