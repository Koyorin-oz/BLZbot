// DESTINATION: niveau/src/utils/discord.ts
import type { BaseMessageOptions, Client, Message, TextBasedChannel } from 'discord.js';
import logger = require('./logger');

export async function fetchTextChannel(client: Client, channelId: string | null): Promise<(TextBasedChannel & { send: Function }) | null> {
    if (!channelId) return null;
    try {
        const ch = await client.channels.fetch(channelId);
        return ch && 'send' in ch ? (ch as TextBasedChannel & { send: Function }) : null;
    } catch {
        return null;
    }
}

export async function sendSafe(client: Client, channelId: string | null, payload: string | BaseMessageOptions | object): Promise<Message | null> {
    const ch = await fetchTextChannel(client, channelId);
    if (!ch) return null;
    try {
        return (await ch.send(typeof payload === 'string' ? { content: payload } : payload)) as Message;
    } catch (e) {
        logger.warn(`[discord] envoi impossible dans ${channelId} : ${(e as Error).message}`);
        return null;
    }
}

export const progressBar = (ratio: number, size = 12): string => {
    const r = Math.max(0, Math.min(1, ratio));
    const filled = Math.round(r * size);
    return `${'▰'.repeat(filled)}${'▱'.repeat(size - filled)}`;
};
