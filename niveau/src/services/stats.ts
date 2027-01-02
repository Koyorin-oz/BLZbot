import db from '../database/database';

export const TEMP_VOICE_STATS_ID = 'temp-voice-category';
export const TEMP_VOICE_STATS_NAME = 'Salon vocal temporaire';

export interface StatsPeriod {
    label: string;
    milliseconds: number;
}

export const STATS_PERIODS: Record<string, StatsPeriod> = {
    '1h': { label: 'Dernière heure', milliseconds: 60 * 60_000 },
    '6h': { label: 'Dernières 6h', milliseconds: 6 * 60 * 60_000 },
    '12h': { label: 'Dernières 12h', milliseconds: 12 * 60 * 60_000 },
    '24h': { label: 'Dernières 24h', milliseconds: 24 * 60 * 60_000 },
    '48h': { label: 'Dernières 48h', milliseconds: 48 * 60 * 60_000 },
    '7j': { label: 'Derniers 7j', milliseconds: 7 * 24 * 60 * 60_000 },
    '14j': { label: 'Derniers 14j', milliseconds: 14 * 24 * 60 * 60_000 },
    '30j': { label: 'Derniers 30j', milliseconds: 30 * 24 * 60 * 60_000 },
    '60j': { label: 'Derniers 60j', milliseconds: 60 * 24 * 60 * 60_000 },
    '90j': { label: 'Derniers 90j', milliseconds: 90 * 24 * 60 * 60_000 },
};

export type StatsView = 'global' | 'salons' | 'vocaux' | 'utilisateur';

export interface GlobalStats {
    messages: number;
    voiceMs: number;
    activeUsers: number;
}

export interface ChannelStats {
    channelId: string;
    channelName: string;
    count: number;
}

export interface UserStats {
    userId: string;
    username: string;
    messages: number;
    voiceMs: number;
}

export interface PersonalStats {
    messages: number;
    previousMessages: number | null;
    voiceMs: number;
    textChannels: ChannelStats[];
    voiceChannels: ChannelStats[];
}

export function recordMessageActivity(
    guildId: string,
    channelId: string,
    channelName: string,
    userId: string,
    occurredAt = Date.now(),
): void {
    db.prepare(
        `INSERT INTO stats_message_events (guild_id, channel_id, channel_name, user_id, occurred_at)
         VALUES (?, ?, ?, ?, ?)`,
    ).run(guildId, channelId, channelName, userId, occurredAt);
}

export function recordVoiceActivity(
    guildId: string,
    channelId: string,
    channelName: string,
    userId: string,
    startedAt: number,
    durationMs: number,
): void {
    if (durationMs <= 0) return;
    db.prepare(
        `INSERT INTO stats_voice_events
         (guild_id, channel_id, channel_name, user_id, started_at, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(guildId, channelId, channelName, userId, startedAt, durationMs);
}

function messageTimeClause(since: number | null): { sql: string; args: number[] } {
    return since === null ? { sql: '', args: [] } : { sql: ' AND occurred_at >= ?', args: [since] };
}

function voiceTimeClause(since: number | null): { sql: string; args: number[] } {
    return since === null
        ? { sql: '', args: [] }
        : { sql: ' AND started_at + duration_ms > ?', args: [since] };
}

function clippedVoiceDuration(since: number | null, until: number): string {
    return since === null
        ? 'SUM(duration_ms)'
        : 'SUM(MAX(0, MIN(started_at + duration_ms, ?) - MAX(started_at, ?)))';
}

function clippedVoiceArgs(since: number | null, until: number): number[] {
    return since === null ? [] : [until, since];
}

export function globalStats(guildId: string, since: number | null, until = Date.now()): GlobalStats {
    const messageClause = messageTimeClause(since);
    const voiceClause = voiceTimeClause(since);
    const messages = (db.prepare(
        `SELECT COUNT(*) AS count FROM stats_message_events
         WHERE guild_id = ? AND occurred_at <= ?${messageClause.sql}`,
    ).get(guildId, until, ...messageClause.args) as { count: number }).count;
    const voiceMs = (db.prepare(
        `SELECT COALESCE(${clippedVoiceDuration(since, until)}, 0) AS duration
         FROM stats_voice_events WHERE guild_id = ? AND started_at <= ?${voiceClause.sql}`,
    ).get(...clippedVoiceArgs(since, until), guildId, until, ...voiceClause.args) as { duration: number }).duration;
    const activeUsers = (db.prepare(
        `SELECT COUNT(DISTINCT user_id) AS count FROM (
            SELECT user_id FROM stats_message_events
            WHERE guild_id = ? AND occurred_at <= ?${messageClause.sql}
            UNION
            SELECT user_id FROM stats_voice_events
            WHERE guild_id = ? AND started_at <= ?${voiceClause.sql}
         )`,
    ).get(guildId, until, ...messageClause.args, guildId, until, ...voiceClause.args) as { count: number }).count;

    return { messages, voiceMs, activeUsers };
}

export function messageChannelCount(guildId: string, since: number | null, until = Date.now()): number {
    const clause = messageTimeClause(since);
    return (db.prepare(
        `SELECT COUNT(DISTINCT channel_id) AS count FROM stats_message_events
         WHERE guild_id = ? AND occurred_at <= ?${clause.sql}`,
    ).get(guildId, until, ...clause.args) as { count: number }).count;
}

export function messageChannelStats(
    guildId: string,
    since: number | null,
    limit = 5,
    until = Date.now(),
    offset = 0,
): ChannelStats[] {
    const clause = messageTimeClause(since);
    return db.prepare(
        `SELECT channel_id AS channelId, MAX(channel_name) AS channelName, COUNT(*) AS count
         FROM stats_message_events
         WHERE guild_id = ? AND occurred_at <= ?${clause.sql}
         GROUP BY channel_id ORDER BY count DESC, channel_id ASC LIMIT ? OFFSET ?`,
    ).all(guildId, until, ...clause.args, limit, offset) as ChannelStats[];
}

export function voiceChannelCount(guildId: string, since: number | null, until = Date.now()): number {
    const clause = voiceTimeClause(since);
    return (db.prepare(
        `SELECT COUNT(DISTINCT channel_id) AS count FROM stats_voice_events
         WHERE guild_id = ? AND started_at <= ?${clause.sql}`,
    ).get(guildId, until, ...clause.args) as { count: number }).count;
}

export function voiceChannelStats(
    guildId: string,
    since: number | null,
    limit = 5,
    until = Date.now(),
    offset = 0,
): ChannelStats[] {
    const clause = voiceTimeClause(since);
    return db.prepare(
        `SELECT channel_id AS channelId, MAX(channel_name) AS channelName,
                COALESCE(${clippedVoiceDuration(since, until)}, 0) AS count
         FROM stats_voice_events
         WHERE guild_id = ? AND started_at <= ?${clause.sql}
         GROUP BY channel_id ORDER BY count DESC, channel_id ASC LIMIT ? OFFSET ?`,
    ).all(...clippedVoiceArgs(since, until), guildId, until, ...clause.args, limit, offset) as ChannelStats[];
}

export function userStatsCount(guildId: string, since: number | null, targetUserId?: string, until = Date.now()): number {
    const messageClause = messageTimeClause(since);
    const voiceClause = voiceTimeClause(since);
    const targetClause = targetUserId ? ' WHERE user_id = ?' : '';
    const targetArgs = targetUserId ? [targetUserId] : [];
    return (db.prepare(
        `WITH message_totals AS (
            SELECT user_id FROM stats_message_events
            WHERE guild_id = ? AND occurred_at <= ?${messageClause.sql} GROUP BY user_id
         ), voice_totals AS (
            SELECT user_id FROM stats_voice_events
            WHERE guild_id = ? AND started_at <= ?${voiceClause.sql} GROUP BY user_id
         ), active_users AS (
            SELECT user_id FROM message_totals UNION SELECT user_id FROM voice_totals
         )
         SELECT COUNT(*) AS count FROM active_users${targetClause}`,
    ).get(
        guildId, until, ...messageClause.args,
        guildId, until, ...voiceClause.args,
        ...targetArgs,
    ) as { count: number }).count;
}

export function userStats(
    guildId: string,
    since: number | null,
    orderBy: 'messages' | 'voice',
    targetUserId?: string,
    limit = 5,
    until = Date.now(),
    offset = 0,
): UserStats[] {
    const messageClause = messageTimeClause(since);
    const voiceClause = voiceTimeClause(since);
    const targetClause = targetUserId ? ' AND activity.user_id = ?' : '';
    const targetArgs = targetUserId ? [targetUserId] : [];
    const order = orderBy === 'voice' ? 'voiceMs DESC, messages DESC' : 'messages DESC, voiceMs DESC';
    return db.prepare(
        `WITH message_totals AS (
            SELECT user_id, COUNT(*) AS messages FROM stats_message_events
            WHERE guild_id = ? AND occurred_at <= ?${messageClause.sql} GROUP BY user_id
         ), voice_totals AS (
            SELECT user_id, COALESCE(${clippedVoiceDuration(since, until)}, 0) AS voiceMs
            FROM stats_voice_events
            WHERE guild_id = ? AND started_at <= ?${voiceClause.sql} GROUP BY user_id
         )
         SELECT activity.user_id AS userId, COALESCE(u.username, 'Joueur') AS username,
                COALESCE(m.messages, 0) AS messages, COALESCE(v.voiceMs, 0) AS voiceMs
         FROM (
            SELECT user_id FROM message_totals
            UNION
            SELECT user_id FROM voice_totals
         ) activity
         LEFT JOIN users u ON u.id = activity.user_id
         LEFT JOIN message_totals m ON m.user_id = activity.user_id
         LEFT JOIN voice_totals v ON v.user_id = activity.user_id
         WHERE 1 = 1${targetClause}
         ORDER BY ${order}, activity.user_id ASC LIMIT ? OFFSET ?`,
    ).all(
        guildId, until, ...messageClause.args,
        ...clippedVoiceArgs(since, until), guildId, until, ...voiceClause.args,
        ...targetArgs, limit, offset,
    ) as UserStats[];
}

export function personalStats(
    guildId: string,
    userId: string,
    since: number | null,
    until: number,
    periodMs: number | null,
): PersonalStats {
    const messageClause = messageTimeClause(since);
    const voiceClause = voiceTimeClause(since);
    const messages = (db.prepare(
        `SELECT COUNT(*) AS count FROM stats_message_events
         WHERE guild_id = ? AND user_id = ? AND occurred_at <= ?${messageClause.sql}`,
    ).get(guildId, userId, until, ...messageClause.args) as { count: number }).count;
    const previousMessages = since === null || periodMs === null
        ? null
        : (db.prepare(
            `SELECT COUNT(*) AS count FROM stats_message_events
             WHERE guild_id = ? AND user_id = ? AND occurred_at >= ? AND occurred_at < ?`,
        ).get(guildId, userId, since - periodMs, since) as { count: number }).count;
    const voiceMs = (db.prepare(
        `SELECT COALESCE(${clippedVoiceDuration(since, until)}, 0) AS duration
         FROM stats_voice_events WHERE guild_id = ? AND user_id = ? AND started_at <= ?${voiceClause.sql}`,
    ).get(...clippedVoiceArgs(since, until), guildId, userId, until, ...voiceClause.args) as { duration: number }).duration;
    const textChannels = db.prepare(
        `SELECT channel_id AS channelId, MAX(channel_name) AS channelName, COUNT(*) AS count
         FROM stats_message_events
         WHERE guild_id = ? AND user_id = ? AND occurred_at <= ?${messageClause.sql}
         GROUP BY channel_id ORDER BY count DESC, channel_id ASC LIMIT 3`,
    ).all(guildId, userId, until, ...messageClause.args) as ChannelStats[];
    const voiceChannels = db.prepare(
        `SELECT channel_id AS channelId, MAX(channel_name) AS channelName,
                COALESCE(${clippedVoiceDuration(since, until)}, 0) AS count
         FROM stats_voice_events
         WHERE guild_id = ? AND user_id = ? AND started_at <= ?${voiceClause.sql}
         GROUP BY channel_id ORDER BY count DESC, channel_id ASC LIMIT 3`,
    ).all(...clippedVoiceArgs(since, until), guildId, userId, until, ...voiceClause.args) as ChannelStats[];

    return { messages, previousMessages, voiceMs, textChannels, voiceChannels };
}
