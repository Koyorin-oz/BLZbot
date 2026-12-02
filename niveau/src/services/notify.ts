// DESTINATION: niveau/src/services/notify.ts
import type { Client } from 'discord.js';
import { env } from '../config/env';
import { RANKS } from '../config/ranks';
import { bus } from './bus';
import { QUEST_BY_KEY, RARITY_META } from './quests/definitions';
import { findUser } from './users';
import { AttachmentBuilder } from 'discord.js';
import { renderLevelUp, renderQuestComplete, renderRankUp, renderStreak } from '../render/announce';
import { PALETTE } from '../render/theme';
import { COLORS, card, hexToInt, v2 } from '../ui/containers';
import { isBlocked } from './progression';
import { xpCostOfLevel } from '../config/ranks';
import logger = require('../utils/logger');
import { sendSafe } from '../utils/discord';
import { syncRankRole, targetGuildIds } from './roles';
import { shouldPing } from './settings';

/** `mentionUserId` : ping réel uniquement si le joueur n'a pas désactivé cette notification dans /parametres. */
async function send(client: Client, channelId: string | null, text: string, color: number = COLORS.main, mentionUserId?: string): Promise<void> {
    if (!channelId) return;
    await sendSafe(client, channelId, v2(card({ description: text, color }), { mentions: mentionUserId ? [mentionUserId] : [] }) as never);
}

/** Annonce en image (canvas) ; repli texte si le rendu ou l'envoi de l'image échoue. */
async function announce(client: Client, userId: string, kind: 'level' | 'rank', value: number): Promise<void> {
    const channelId = kind === 'level' ? env.channels.levelUp : env.channels.rankUp;
    if (!channelId) return;
    const u = findUser(userId);
    if (!u) return;
    const rank = RANKS[kind === 'rank' ? value : u.rank_index];
    const ping = shouldPing(userId, kind === 'level' ? 'notify_level_up' : 'notify_rank_up') ? userId : undefined;
    const discordUser = await client.users.fetch(userId).catch(() => null);
    const name = discordUser?.globalName ?? discordUser?.username ?? u.username;
    const base = { name, avatarUrl: discordUser?.displayAvatarURL({ extension: 'png', size: 128 }), rank: { key: rank.key, color: rank.color, name: rank.name } };
    try {
        const png = kind === 'level'
            ? await renderLevelUp({ ...base, level: value, ratio: Math.min(1, u.xp / xpCostOfLevel(u.level + 1)), blocked: isBlocked(u) })
            : await renderRankUp(base);
        const alt = kind === 'level' ? `${name} passe niveau ${value}` : `${name} accède au rang ${rank.name}`;
        await sendSafe(client, channelId, v2(card({ image: 'annonce.png', imageAlt: alt, color: hexToInt(rank.color), footer: `<@${userId}>` }), { files: [new AttachmentBuilder(png, { name: 'annonce.png' })], mentions: ping ? [ping] : [] }));
    } catch (e) {
        logger.warn(`[notify] annonce en image impossible : ${(e as Error).message}`);
        await send(client, channelId, kind === 'level' ? `⬆️ <@${userId}> passe **niveau ${value}** !` : `🏆 <@${userId}> accède au rang **${rank.name}** !`, kind === 'level' ? COLORS.ok : COLORS.gold, ping);
    }
}

async function announceStreak(client: Client, userId: string, streak: number, reward: number): Promise<void> {
    const channelId = env.channels.streak;
    if (!channelId) return;
    const user = findUser(userId);
    if (!user) return;
    const rank = RANKS[user.rank_index];
    if (!rank) {
        logger.warn(`[notify] rang invalide ${user.rank_index} pour l'annonce de streak de ${userId}`);
        return;
    }
    const ping = shouldPing(userId, 'notify_streak') ? userId : undefined;
    const discordUser = await client.users.fetch(userId).catch(() => null);
    const name = discordUser?.globalName ?? discordUser?.username ?? user.username;
    const base = { name, avatarUrl: discordUser?.displayAvatarURL({ extension: 'png', size: 128 }), rank: { key: rank.key, color: rank.color, name: rank.name } };
    try {
        const png = await renderStreak({ ...base, streak, reward });
        await sendSafe(client, channelId, v2(card({ image: 'annonce.png', imageAlt: `${name} valide une streak de ${streak} jour${streak > 1 ? 's' : ''}`, color: hexToInt(PALETTE.gold), footer: `<@${userId}>` }), {
            files: [new AttachmentBuilder(png, { name: 'annonce.png' })],
            mentions: ping ? [ping] : [],
        }));
    } catch (e) {
        logger.warn(`[notify] annonce de streak en image impossible : ${(e as Error).message}`);
        await send(client, channelId, `🔥 <@${userId}> valide sa streak : **${streak} jour${streak > 1 ? 's' : ''}**${reward ? ` (+${reward.toLocaleString('fr-FR')} starss)` : ''}`, COLORS.warn, ping);
    }
}

async function announceQuest(client: Client, userId: string, questKey: string): Promise<void> {
    const channelId = env.channels.quest;
    const def = QUEST_BY_KEY.get(questKey);
    const user = findUser(userId);
    if (!channelId || !def || !user) return;
    const rank = RANKS[user.rank_index];
    if (!rank) {
        logger.warn(`[notify] rang invalide ${user.rank_index} pour l'annonce de quête de ${userId}`);
        return;
    }
    const ping = shouldPing(userId, 'notify_quest_complete') ? userId : undefined;
    const discordUser = await client.users.fetch(userId).catch(() => null);
    const name = discordUser?.globalName ?? discordUser?.username ?? user.username;
    const base = { name, avatarUrl: discordUser?.displayAvatarURL({ extension: 'png', size: 128 }), rank: { key: rank.key, color: rank.color, name: rank.name } };
    const rarity = RARITY_META[def.rarity];
    const fallback = `✅ <@${userId}> a terminé la quête : **${def.title}**`;
    try {
        const png = await renderQuestComplete({
            ...base,
            title: def.title,
            rarityLabel: rarity.label,
            rarityColor: rarity.color,
            starss: def.reward.starss,
            xp: def.reward.xp,
        });
        await sendSafe(client, channelId, v2(card({ image: 'annonce.png', imageAlt: `${name} termine la quête ${def.title}`, color: hexToInt(rarity.color), footer: `<@${userId}>` }), {
            files: [new AttachmentBuilder(png, { name: 'annonce.png' })],
            mentions: ping ? [ping] : [],
        }));
    } catch (e) {
        logger.warn(`[notify] annonce de quête en image impossible : ${(e as Error).message}`);
        await send(client, channelId, fallback, COLORS.ok, ping);
    }
}

/** Branche les annonces (niveau / rang / streak / quête) et la synchro des rôles de rang. */
export function initNotifications(client: Client): void {
    bus.onT('levelUp', ({ userId, level }) => { void announce(client, userId, 'level', level); });
    bus.onT('rankUp', ({ userId, rankIndex }) => {
        void announce(client, userId, 'rank', rankIndex);
        void (async () => {
            for (const gid of targetGuildIds(client)) {
                const member = await client.guilds.cache.get(gid)?.members.fetch(userId).catch(() => null);
                if (member) await syncRankRole(member, rankIndex);
            }
        })();
    });
    bus.onT('questDone', ({ userId, questKey }) => { void announceQuest(client, userId, questKey); });
}

export async function notifyStreak(client: Client, userId: string, streak: number, reward: number): Promise<void> {
    await announceStreak(client, userId, streak, reward);
}