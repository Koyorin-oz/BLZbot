// DESTINATION: niveau/src/services/tempvoice/service.ts
import {
    ChannelType, Client, Guild, GuildMember, OverwriteResolvable, PermissionFlagsBits, TextChannel, VoiceBasedChannel, VoiceChannel, VoiceState,
} from 'discord.js';
import db from '../../database/database';
import { v2, v2Edit } from '../../ui/containers';
import logger = require('../../utils/logger');
import { targetGuildIds } from '../roles';
import { getTempVoiceConfig } from './config';
import { panelCard } from './panel';

const P = PermissionFlagsBits;

// ───────────── Préférences de nom (conservées de l'ancien système) ─────────────
const sanitizeName = (raw: string): string => String(raw || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 100);

export function savedRoomName(guildId: string, userId: string): string | null {
    const row = db.prepare('SELECT channel_name FROM private_voice_room_prefs WHERE guild_id = ? AND user_id = ?').get(guildId, userId) as { channel_name: string } | undefined;
    return sanitizeName(row?.channel_name ?? '') || null;
}

export function saveRoomName(guildId: string, userId: string, name: string): void {
    const clean = sanitizeName(name);
    if (!clean) return;
    db.prepare(
        `INSERT INTO private_voice_room_prefs (guild_id, user_id, channel_name, updated_ms) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET channel_name = excluded.channel_name, updated_ms = excluded.updated_ms`,
    ).run(guildId, userId, clean, Date.now());
}

const defaultName = (member: GuildMember): string => `Salon de ${String(member.displayName || member.user.username || 'membre').replace(/[\r\n\t]/g, ' ').trim()}`.slice(0, 100);

// ───────────── Registre (SQLite) ─────────────
export interface RoomRow { channel_id: string; guild_id: string; owner_id: string; panel_message_id: string | null }

export const getRoom = (channelId: string): RoomRow | undefined =>
    db.prepare('SELECT * FROM tempvoice_rooms WHERE channel_id = ?').get(channelId) as RoomRow | undefined;
const roomOfOwner = (guildId: string, ownerId: string): RoomRow | undefined =>
    db.prepare('SELECT * FROM tempvoice_rooms WHERE guild_id = ? AND owner_id = ?').get(guildId, ownerId) as RoomRow | undefined;
const removeRoom = (channelId: string): void => { db.prepare('DELETE FROM tempvoice_rooms WHERE channel_id = ?').run(channelId); };

// ───────────── Permissions ─────────────
function lobbyOverwrites(guild: Guild): OverwriteResolvable[] {
    const rows: OverwriteResolvable[] = [{ id: guild.id, allow: [P.ViewChannel, P.Connect], deny: [P.Speak, P.Stream, P.UseVAD] }];
    const botId = guild.client.user?.id;
    if (botId) rows.push({ id: botId, allow: [P.ViewChannel, P.Connect, P.ManageChannels, P.MoveMembers, P.MuteMembers, P.DeafenMembers, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] });
    return rows;
}

export function roomOverwrites(guild: Guild, ownerId: string): OverwriteResolvable[] {
    const rows: OverwriteResolvable[] = [
        { id: guild.id, allow: [P.ViewChannel, P.Connect, P.Speak] },
        { id: ownerId, allow: [P.ViewChannel, P.Connect, P.Speak, P.MuteMembers, P.DeafenMembers, P.MoveMembers, P.ManageChannels] },
    ];
    const botId = guild.client.user?.id;
    if (botId) rows.push({ id: botId, allow: [P.ViewChannel, P.Connect, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.ManageChannels] });
    return rows;
}

// ───────────── Lobby ─────────────
const lobbyByGuild = new Map<string, string>();

export function isLobby(guildId: string, channelId: string): boolean {
    return lobbyByGuild.get(guildId) === channelId || getTempVoiceConfig().lobbyChannelId === channelId;
}

/** Trouve le lobby (par ID, puis par nom) ou le crée dans la catégorie. Jamais supprimé par le bot. */
export async function ensureLobby(guild: Guild): Promise<VoiceChannel | null> {
    const cfg = getTempVoiceConfig();
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me?.permissions.has(P.ManageChannels)) { logger.warn(`[tempvoice] « Gérer les salons » manquant sur ${guild.name}`); return null; }
    const category = await guild.channels.fetch(cfg.categoryId).catch(() => null);
    if (!category || category.type !== ChannelType.GuildCategory) { logger.warn(`[tempvoice] Catégorie ${cfg.categoryId} introuvable sur ${guild.name} (PRIVATE_ROOM_CATEGORY_ID)`); return null; }

    await guild.channels.fetch().catch(() => null);
    let lobby = (await guild.channels.fetch(cfg.lobbyChannelId).catch(() => null)) as VoiceChannel | null;
    if (!lobby || lobby.type !== ChannelType.GuildVoice) {
        lobby = (guild.channels.cache.find((c) => c.type === ChannelType.GuildVoice && c.parentId === cfg.categoryId && c.name === cfg.lobbyName) as VoiceChannel | undefined) ?? null;
    }
    if (!lobby) {
        lobby = await guild.channels.create({ name: cfg.lobbyName.slice(0, 100), type: ChannelType.GuildVoice, parent: cfg.categoryId, permissionOverwrites: lobbyOverwrites(guild), reason: 'BLZbot — lobby Temp Voice' });
    } else {
        if (lobby.parentId !== cfg.categoryId) await lobby.setParent(cfg.categoryId, { lockPermissions: false }).catch(() => null);
        await lobby.permissionOverwrites.set(lobbyOverwrites(guild), 'BLZbot — permissions lobby').catch(() => null);
    }
    lobbyByGuild.set(guild.id, lobby.id);
    return lobby;
}

const humansIn = (ch: VoiceBasedChannel): GuildMember[] => [...ch.members.values()].filter((m) => !m.user.bot);

async function setLobbyRestrictions(member: GuildMember, on: boolean): Promise<void> {
    if (!member.voice.channelId) return;
    await member.voice.setMute(on).catch(() => null);
    await member.voice.setDeaf(on).catch(() => null);
}

// ───────────── Panneau ─────────────
export async function refreshPanel(channel: VoiceBasedChannel): Promise<void> {
    const room = getRoom(channel.id);
    if (!room?.panel_message_id) return;
    const msg = await (channel as unknown as TextChannel).messages.fetch(room.panel_message_id).catch(() => null);
    if (msg) await msg.edit(v2Edit(panelCard(channel, room.owner_id)) as never).catch(() => null);
}

async function postPanel(channel: VoiceChannel, ownerId: string): Promise<void> {
    try {
        const msg = await channel.send(v2(panelCard(channel, ownerId), { mentions: [ownerId] }) as never);
        db.prepare('UPDATE tempvoice_rooms SET panel_message_id = ? WHERE channel_id = ?').run(msg.id, channel.id);
    } catch (e) {
        logger.warn(`[tempvoice] Panneau impossible dans ${channel.name} : ${(e as Error).message} — vérifie « Envoyer des messages » pour le bot sur les vocaux de la catégorie.`);
    }
}

// ───────────── Cycle de vie ─────────────
async function createRoom(member: GuildMember): Promise<VoiceChannel | null> {
    const { guild } = member;
    const cfg = getTempVoiceConfig();
    const me = guild.members.me;
    if (!me?.permissions.has(P.ManageChannels) || !me.permissions.has(P.MoveMembers)) {
        logger.warn('[tempvoice] Il faut « Gérer les salons » et « Déplacer les membres ».');
        return null;
    }
    const channel = await guild.channels.create({
        name: savedRoomName(guild.id, member.id) ?? defaultName(member),
        type: ChannelType.GuildVoice,
        parent: cfg.categoryId,
        permissionOverwrites: roomOverwrites(guild, member.id),
        reason: `Temp Voice — ${member.user.tag}`,
    });
    db.prepare('INSERT OR REPLACE INTO tempvoice_rooms (channel_id, guild_id, owner_id, created_at) VALUES (?, ?, ?, ?)').run(channel.id, guild.id, member.id, Date.now());
    await postPanel(channel, member.id);
    if (member.voice.channelId) {
        await member.voice.setChannel(channel).catch((e: Error) => logger.warn(`[tempvoice] déplacement impossible : ${e.message}`));
        await setLobbyRestrictions(member, false);
    }
    logger.info(`[tempvoice] salon créé : ${channel.name} (${member.user.tag})`);
    return channel;
}

export async function deleteRoom(channel: VoiceBasedChannel, reason: string): Promise<void> {
    removeRoom(channel.id);
    await channel.delete(reason).catch((e: Error) => logger.debug(`[tempvoice] suppression : ${e.message}`));
}

export async function transferOwnership(channel: VoiceBasedChannel, newOwnerId: string): Promise<void> {
    const room = getRoom(channel.id);
    if (!room) return;
    const guild = channel.guild;
    await channel.permissionOverwrites.delete(room.owner_id).catch(() => null);
    await channel.permissionOverwrites.set([
        ...channel.permissionOverwrites.cache.filter((o) => o.id !== room.owner_id && o.id !== newOwnerId).map((o) => ({ id: o.id, allow: o.allow, deny: o.deny })),
        ...roomOverwrites(guild, newOwnerId).filter((o) => o.id === newOwnerId),
    ]).catch((e: Error) => logger.warn(`[tempvoice] transfert : ${e.message}`));
    db.prepare('UPDATE tempvoice_rooms SET owner_id = ? WHERE channel_id = ?').run(newOwnerId, channel.id);
    await refreshPanel(channel);
}

/** Branché sur voiceStateUpdate : lobby → création, salon vide → suppression, propriétaire parti → transfert. */
export async function handleVoiceStateUpdate(client: Client, oldState: VoiceState, newState: VoiceState): Promise<void> {
    const cfg = getTempVoiceConfig();
    if (!cfg.enabled) return;
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) return;
    if (!targetGuildIds(client).includes(member.guild.id)) return;

    // 1) arrivée dans le lobby
    if (newState.channelId && newState.channelId !== oldState.channelId && isLobby(newState.guild.id, newState.channelId)) {
        await setLobbyRestrictions(member, true);
        const existing = roomOfOwner(member.guild.id, member.id);
        const channel = existing ? ((await member.guild.channels.fetch(existing.channel_id).catch(() => null)) as VoiceChannel | null) : null;
        if (channel?.isVoiceBased()) {
            await member.voice.setChannel(channel).catch(() => null);
            await setLobbyRestrictions(member, false);
        } else {
            if (existing) removeRoom(existing.channel_id);
            const created = await createRoom(member).catch((e: Error) => { logger.error(`[tempvoice] création : ${e.message}`); return null; });
            if (!created) await setLobbyRestrictions(member, false);
        }
    }

    // 2) départ d'un salon temporaire
    if (oldState.channelId && oldState.channelId !== newState.channelId) {
        const room = getRoom(oldState.channelId);
        const channel = room ? ((oldState.channel ?? (await oldState.guild.channels.fetch(oldState.channelId).catch(() => null))) as VoiceBasedChannel | null) : null;
        if (room && channel?.isVoiceBased()) {
            const humans = humansIn(channel);
            if (!humans.length) await deleteRoom(channel, 'Salon temporaire vide');
            else if (room.owner_id === member.id) await transferOwnership(channel, humans[0].id);
        }
    }
}

/** Au démarrage : nettoie les salons morts, supprime les salons vides, adopte les anciens salons occupés. */
export async function syncOnStartup(client: Client): Promise<void> {
    const cfg = getTempVoiceConfig();
    if (!cfg.enabled) return;
    for (const gid of targetGuildIds(client)) {
        const guild = client.guilds.cache.get(gid);
        if (!guild) continue;
        const lobby = await ensureLobby(guild).catch((e: Error) => { logger.warn(`[tempvoice] lobby : ${e.message}`); return null; });
        if (!lobby) continue;
        const known = new Set((db.prepare('SELECT channel_id FROM tempvoice_rooms WHERE guild_id = ?').all(gid) as Array<{ channel_id: string }>).map((r) => r.channel_id));
        for (const id of known) {
            const ch = (await guild.channels.fetch(id).catch(() => null)) as VoiceBasedChannel | null;
            if (!ch?.isVoiceBased()) { removeRoom(id); continue; }
            if (!humansIn(ch).length) await deleteRoom(ch, 'Salon temporaire vide (nettoyage au démarrage)');
        }
        for (const ch of guild.channels.cache.values()) {
            if (ch.parentId !== cfg.categoryId || !ch.isVoiceBased() || ch.id === lobby.id || known.has(ch.id)) continue;
            if (!humansIn(ch).length) { await ch.delete('Salon vide non suivi (nettoyage au démarrage)').catch(() => null); continue; }
            // Ancien salon encore occupé : le propriétaire est celui qui a « Gérer le salon ».
            const owner = ch.permissionOverwrites.cache.find((o) => o.id !== guild.id && o.id !== client.user?.id && o.allow.has(P.ManageChannels));
            if (owner) db.prepare('INSERT OR IGNORE INTO tempvoice_rooms (channel_id, guild_id, owner_id, created_at) VALUES (?, ?, ?, ?)').run(ch.id, gid, owner.id, Date.now());
        }
    }
}
