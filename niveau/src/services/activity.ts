// DESTINATION: niveau/src/services/activity.ts
import { ChannelType, Client, Message, MessageFlags } from 'discord.js';
import { env } from '../config/env';
import { addToColumn, getUser } from './users';
import { grantStarss } from './economy';
import { addTp, getGroupInfo, getGroupOfUser } from './groups';
import { getMultipliers, grantXp } from './progression';
import { handleQuestEvent } from './quests/service';
import { recordStaffReply, trackCardMedia, trackCardReaction, trackEligibleVoiceMinute } from './cards/service';
import { recordStreakActivity } from './streak';
import { notifyStreak } from './notify';
import * as noel from './noel/service';
import { recordMessageActivity, recordVoiceActivity, TEMP_VOICE_STATS_ID, TEMP_VOICE_STATS_NAME } from './stats';
import { getTempVoiceConfig } from './tempvoice/config';
import { getSlashDeployGuildIds } from '../../../blzbot-env';
import logger = require('../utils/logger');

// ─────────────── Valeurs de base ───────────────
export const XP_PER_MESSAGE = 10;
export const XP_PER_VOICE_MINUTE = 15;
export const STARSS_PER_MESSAGE = 15;
export const STARSS_PER_VOICE_MINUTE = 30;
export const TP_PER_MESSAGE = 10;
export const TP_PER_VOICE_MINUTE = 15;
/** Anti-spam : un message ne rapporte que toutes les X ms par joueur. */
export const MESSAGE_REWARD_COOLDOWN_MS = 3_000;
/** Fenêtre pendant laquelle un autre membre du groupe doit avoir écrit dans le même salon. */
export const GROUP_MESSAGE_WINDOW_MS = 3 * 60_000;

const lastReward = new Map<string, number>();
/** channelId -> (userId -> dernier message) — pour les TP de groupe. */
const lastInChannel = new Map<string, Map<string, number>>();

export function isTrackedGuild(client: Client, guildId: string | null): boolean {
    if (!guildId) return false;
    const ids = getSlashDeployGuildIds() as string[];
    return ids.length ? ids.includes(guildId) : client.guilds.cache.has(guildId);
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i;
const STATS_TEXT_CHANNEL_TYPES = new Set<ChannelType>([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.AnnouncementThread,
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
]);

export function countImages(message: Message): number {
    let n = 0;
    for (const a of message.attachments.values()) {
        if (a.contentType?.startsWith('image/') || IMAGE_EXT.test(a.name ?? a.url)) n++;
    }
    return n;
}

type MediaMessage = Pick<Message, 'attachments' | 'embeds' | 'content'>;

export function hasGif(message: MediaMessage): boolean {
    for (const a of message.attachments.values()) if (a.contentType === 'image/gif' || /\.gif(\?.*)?$/i.test(a.name ?? '')) return true;
    if (message.embeds.some((e) => e.data.type === 'gifv' || /tenor\.com|giphy\.com/i.test(e.url ?? ''))) return true;
    return /(tenor\.com|giphy\.com|\.gif(\?|\s|$))/i.test(message.content);
}

export function countCardMedia(message: MediaMessage): { images: number; gifs: number } {
    let images = 0;
    let gifs = 0;
    const seenUrls = new Set<string>();
    for (const attachment of message.attachments.values()) {
        const source = `${attachment.name ?? ''} ${attachment.url}`;
        const isGif = attachment.contentType === 'image/gif' || /\.gif(?:[?#].*)?$/i.test(source);
        if (isGif) gifs++;
        else if (attachment.contentType?.startsWith('image/') || IMAGE_EXT.test(source)) images++;
        seenUrls.add(attachment.url);
    }

    for (const embed of message.embeds) {
        const embedMedia = [embed.image?.url, embed.thumbnail?.url, embed.video?.url].filter((url): url is string => !!url);
        const isGifEmbed = embed.data.type === 'gifv' || /tenor\.com|giphy\.com/i.test(embed.url ?? '')
            || embedMedia.some((url) => /\.gif(?:[?#].*)?$/i.test(url));
        if (isGifEmbed) {
            const url = embed.url ?? embed.video?.url ?? embed.image?.url ?? embed.thumbnail?.url;
            if (!url || !seenUrls.has(url)) {
                gifs++;
                if (url) seenUrls.add(url);
            }
            continue;
        }
        for (const url of embedMedia) {
            if (url && !seenUrls.has(url) && IMAGE_EXT.test(url)) {
                images++;
                seenUrls.add(url);
            }
        }
    }

    const linkedMedia = [...message.content.matchAll(/https?:\/\/[^\s<>]+/gi)]
        .map((match) => match[0].replace(/[),.!?]+$/, ''))
        .filter((url) => IMAGE_EXT.test(url) || /tenor\.com|giphy\.com/i.test(url));
    for (const url of new Set(linkedMedia)) {
        if (seenUrls.has(url)) continue;
        if (/\.gif(?:[?#].*)?$/i.test(url) || /tenor\.com|giphy\.com/i.test(url)) {
            gifs++;
            seenUrls.add(url);
        } else if (IMAGE_EXT.test(url)) {
            images++;
            seenUrls.add(url);
        }
    }

    if (!gifs && hasGif(message)) gifs = 1;
    return { images, gifs };
}

function groupTpForMessage(message: Message): boolean {
    const g = getGroupOfUser(message.author.id);
    const now = Date.now();
    const channelMap = lastInChannel.get(message.channelId) ?? new Map<string, number>();
    lastInChannel.set(message.channelId, channelMap);
    let ok = false;
    if (g) {
        const info = getGroupInfo(g.id);
        ok = !!info?.members.some((m) => m.user_id !== message.author.id && now - (channelMap.get(m.user_id) ?? 0) <= GROUP_MESSAGE_WINDOW_MS);
    }
    channelMap.set(message.author.id, now);
    return ok;
}

export async function handleMessage(message: Message, client: Client): Promise<void> {
    if (message.author.bot || !message.guildId || !isTrackedGuild(client, message.guildId)) return;
    const userId = message.author.id;
    getUser(userId, message.author.username);

    const now = Date.now();
    if (STATS_TEXT_CHANNEL_TYPES.has(message.channel.type)) {
        const channelName = 'name' in message.channel ? String(message.channel.name) : message.channelId;
        recordMessageActivity(message.guildId, message.channelId, channelName, userId, now);
    }
    const rewardable = now - (lastReward.get(userId) ?? 0) >= MESSAGE_REWARD_COOLDOWN_MS;
    const images = countImages(message);
    const inMedias = !!env.channels.medias && message.channelId === env.channels.medias;
    const cardMedia = countCardMedia(message);

    // Stats permanentes
    addToColumn(userId, 'messages', 1);
    if (images > 0 && inMedias) addToColumn(userId, 'images', images);
    trackCardMedia(userId, cardMedia.images, cardMedia.gifs);

    // XP / starss (activité)
    if (rewardable) {
        lastReward.set(userId, now);
        const mult = getMultipliers(userId);
        grantXp(userId, XP_PER_MESSAGE * mult.xp, 'activity');
        grantStarss(userId, Math.round(STARSS_PER_MESSAGE * mult.starss));
        if (groupTpForMessage(message)) addTp(userId, TP_PER_MESSAGE);
    }

    // Streak
    const streak = recordStreakActivity(userId, { messages: 1 });
    if (streak.validated) void notifyStreak(client, userId, streak.streak, streak.reward);

    // Quêtes
    let repliedRankIndex: number | null = null;
    if (message.reference?.messageId) {
        const ref = await message.fetchReference().catch((error) => {
            logger.warn(`[cards] référence du message ${message.id} non récupérée : ${(error as Error).message}`);
            return null;
        });
        if (ref && !ref.author.bot && ref.author.id !== userId) {
            repliedRankIndex = getUser(ref.author.id, ref.author.username).rank_index;
            const authorMember = message.member ?? (message.guild ? await message.guild.members.fetch(userId).catch((error) => {
                logger.warn(`[cards] membre ${userId} inaccessible pour vérifier une réponse staff : ${(error as Error).message}`);
                return null;
            }) : null);
            recordStaffReply(ref.author.id, userId, new Set(authorMember?.roles.cache.keys()));
        }
    }
    handleQuestEvent(userId, { t: 'message', content: message.content, images, inMedias, repliedRankIndex });

    // Event Noël
    const isGeneral = !!env.channels.general && message.channelId === env.channels.general;
    const isVoiceMessage = message.flags.has(MessageFlags.IsVoiceMessage);
    noel.onMessage({
        userId, isGeneral, isVoiceMessage,
        voiceSeconds: isVoiceMessage ? Math.floor(message.attachments.first()?.duration ?? 0) : 0,
        isGif: hasGif(message), images, inMedias,
    });
}

export function handleReaction(userId: string, messageId: string, channelId: string): void {
    trackCardReaction(userId, messageId);
    handleQuestEvent(userId, { t: 'reaction', messageId });
    if (env.channels.general && channelId === env.channels.general) noel.onGeneralReaction(messageId);
}

// ─────────────── Vocal (tick toutes les 60 s) ───────────────
const voiceSession = new Map<string, number>();
let lastStatsVoiceTickAt: number | null = null;

export async function voiceTick(client: Client): Promise<void> {
    const statsTickAt = Date.now();
    const statsDurationMs = lastStatsVoiceTickAt === null ? 0 : Math.min(statsTickAt - lastStatsVoiceTickAt, 90_000);
    const statsStartedAt = statsTickAt - statsDurationMs;
    const tempVoiceCategoryId = getTempVoiceConfig().categoryId;
    lastStatsVoiceTickAt = statsTickAt;
    const ids = (getSlashDeployGuildIds() as string[]).length ? (getSlashDeployGuildIds() as string[]) : [...client.guilds.cache.keys()];
    const present = new Set<string>();
    const snapshot: noel.VoiceChannelSnapshot[] = [];

    for (const gid of ids) {
        const guild = client.guilds.cache.get(gid);
        if (!guild) continue;
        const byChannel = new Map<string, Array<import('discord.js').VoiceState>>();
        for (const vs of guild.voiceStates.cache.values()) {
            if (!vs.channelId || !vs.member || vs.member.user.bot || vs.channelId === guild.afkChannelId) continue;
            const ch = vs.channel;
            if (ch && (ch.type === ChannelType.GuildStageVoice)) continue;
            (byChannel.get(vs.channelId) ?? byChannel.set(vs.channelId, []).get(vs.channelId)!).push(vs);
        }

        for (const [channelId, states] of byChannel) {
            const ch = states[0]?.channel ?? guild.channels.cache.get(channelId);
            if (gid === env.guildId || !env.guildId) snapshot.push({ channelId, count: states.length });
            const alone = states.length < 2;
            for (const vs of states) {
                const userId = vs.id;
                if (statsDurationMs > 0) {
                    const isTempVoice = ch?.parentId === tempVoiceCategoryId;
                    recordVoiceActivity(
                        gid,
                        isTempVoice ? TEMP_VOICE_STATS_ID : channelId,
                        isTempVoice ? TEMP_VOICE_STATS_NAME : ch?.name ?? channelId,
                        userId,
                        statsStartedAt,
                        statsDurationMs,
                    );
                }
                present.add(userId);
                const session = (voiceSession.get(userId) ?? 0) + 1;
                voiceSession.set(userId, session);
                if (vs.serverMute || vs.serverDeaf) continue;

                getUser(userId, vs.member!.user.username);
                handleQuestEvent(userId, { t: 'voice', sessionMinutes: session });
                noel.onVoiceMinute(userId);
                if (alone) continue; // aucune récompense seul dans un salon

                addToColumn(userId, 'voice_minutes', 1);
                if (!vs.mute && !vs.selfMute && !vs.deaf && !vs.selfDeaf) trackEligibleVoiceMinute(userId);
                const mult = getMultipliers(userId);
                grantXp(userId, XP_PER_VOICE_MINUTE * mult.xp, 'activity');
                grantStarss(userId, Math.round(STARSS_PER_VOICE_MINUTE * mult.starss));

                const streak = recordStreakActivity(userId, { voiceMinutes: 1 });
                if (streak.validated) void notifyStreak(client, userId, streak.streak, streak.reward);

                // TP de groupe : ≥ 1 autre membre du groupe dans le salon et ≥ 2 membres démutés (toi inclus).
                const g = getGroupOfUser(userId);
                if (g && !vs.mute && !vs.selfMute) {
                    const info = getGroupInfo(g.id);
                    const mates = states.filter((s) => info?.members.some((m) => m.user_id === s.id));
                    const unmuted = mates.filter((s) => !s.mute && !s.selfMute);
                    if (mates.length >= 2 && unmuted.length >= 2) addTp(userId, TP_PER_VOICE_MINUTE);
                }
            }
        }
    }

    for (const uid of [...voiceSession.keys()]) if (!present.has(uid)) voiceSession.delete(uid);
    noel.onVoiceSnapshot(snapshot);
}

export function startVoiceLoop(client: Client): void {
    lastStatsVoiceTickAt = Date.now();
    setInterval(() => {
        voiceTick(client).catch((e) => logger.error(`[voice] tick : ${(e as Error).stack || e}`));
    }, 60_000).unref();
}
