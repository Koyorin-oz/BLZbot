// DESTINATION: niveau/src/services/notify.ts
import type { Client } from 'discord.js';
import { env } from '../config/env';
import { RANKS } from '../config/ranks';
import { bus } from './bus';
import { QUEST_BY_KEY } from './quests/definitions';
import { findUser } from './users';
import { COLORS, card, v2 } from '../ui/containers';
import { sendSafe } from '../utils/discord';
import { syncRankRole, targetGuildIds } from './roles';

async function send(client: Client, channelId: string | null, text: string, color: number = COLORS.main): Promise<void> {
    if (!channelId) return;
    await sendSafe(client, channelId, v2(card({ description: text, color })) as never);
}

/** Branche les notifications (niveau / rang / quête) et la synchro des rôles de rang. */
export function initNotifications(client: Client): void {
    bus.onT('levelUp', ({ userId, level }) => {
        void send(client, env.channels.levelUp, `⬆️ <@${userId}> passe **niveau ${level}** !`, COLORS.ok);
    });
    bus.onT('rankUp', ({ userId, rankIndex }) => {
        void send(client, env.channels.rankUp, `🏆 <@${userId}> accède au rang **${RANKS[rankIndex].name}** !`, COLORS.gold);
        void (async () => {
            for (const gid of targetGuildIds(client)) {
                const member = await client.guilds.cache.get(gid)?.members.fetch(userId).catch(() => null);
                if (member) await syncRankRole(member, rankIndex);
            }
        })();
    });
    bus.onT('questDone', ({ userId, questKey }) => {
        const def = QUEST_BY_KEY.get(questKey);
        if (def) void send(client, env.channels.quest, `✅ <@${userId}> a terminé la quête : **${def.title}**`, COLORS.ok);
    });
}

export async function notifyStreak(client: Client, userId: string, streak: number, reward: number): Promise<void> {
    const u = findUser(userId);
    if (!u) return;
    await send(client, env.channels.streak, `🔥 <@${userId}> valide sa streak : **${streak} jour${streak > 1 ? 's' : ''}**${reward ? ` (+${reward.toLocaleString('fr-FR')} starss)` : ''}`, COLORS.warn);
}
