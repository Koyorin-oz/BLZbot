// DESTINATION: niveau/src/services/vip-role.ts
/**
 * Rôle VIP personnalisable des BOOSTERS (/role-vip) : un rôle par booster (nom, couleur / dégradé, icône).
 * Source de vérité = le rôle Discord lui-même ; la base ne garde que « quel rôle appartient à quel joueur ».
 */
import { Client, Guild, GuildFeature, GuildMember, Role } from 'discord.js';
import db from '../database/database';
import { env } from '../config/env';
import { RANKS } from '../config/ranks';
import { compressForRoleIcon } from '../utils/image-compress';
import logger = require('../utils/logger');
import { targetGuildIds } from './roles';

export const HEX_TOOL_URL = 'https://htmlcolorcodes.com/';
/** Rôle « Server Booster » du serveur BLZ : le rôle VIP est placé juste au-dessus (surchargeable par VIP_ROLE_ANCHOR_ID). */
const DEFAULT_BOOSTER_ROLE_ID = '1170361439345704962';
export const ICON_LIMIT_KO = 256;

// ───────────── Accès ─────────────
/** Booster = au moins 1 boost actif (l'API n'expose pas le nombre exact de boosts). */
export const isBooster = (member: GuildMember): boolean => !!member.premiumSince;

// ───────────── Couleurs (fonctions pures, testées) ─────────────
export const toHex = (n: number): string => `#${n.toString(16).padStart(6, '0').toUpperCase()}`;

/** `#F00`, `f00`, `#FF0000`, `ff0000` → entier RGB ; sinon null. */
export function parseHex(raw: string): number | null {
    let h = String(raw ?? '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
    return /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : null;
}

/** Discord lit « 0 » comme « aucune couleur » : un noir choisi volontairement devient #010101. */
export const avoidZero = (n: number): number => (n === 0 ? 0x010101 : n);

/** Règle métier : une couleur secondaire sans primaire devient la primaire. null = rien à appliquer. */
export function normalizeColors(primary: number | null, secondary: number | null): { primary: number; secondary: number | null } | null {
    if (primary === null && secondary === null) return null;
    if (primary === null) return { primary: secondary as number, secondary: null };
    return { primary, secondary };
}

/** « **`#FF0000`** » puis, s'il y a un dégradé, « → **`#0000FF`** ». */
export function formatColors(primary: number | null, secondary: number | null): string {
    if (primary === null) return '*Aucune couleur*';
    const p = `**\`${toHex(primary)}\`**`;
    return secondary !== null ? `${p} -> **\`${toHex(secondary)}\`**` : p;
}

// ───────────── Base ─────────────
interface VipRow { guild_id: string; user_id: string; role_id: string }
const selectRow = db.prepare('SELECT guild_id, user_id, role_id FROM vip_roles WHERE guild_id = ? AND user_id = ?');
const insertRow = db.prepare('INSERT OR REPLACE INTO vip_roles (guild_id, user_id, role_id, created_at) VALUES (?, ?, ?, ?)');
const deleteRow = db.prepare('DELETE FROM vip_roles WHERE guild_id = ? AND user_id = ?');
const deleteRoleOwners = db.prepare('DELETE FROM vip_roles WHERE guild_id = ? AND role_id = ?');
const rowsOfGuild = db.prepare('SELECT guild_id, user_id, role_id FROM vip_roles WHERE guild_id = ?');

export interface VipRoleOwner { userId: string; roleId: string }

export function vipRoleOwner(guildId: string, roleId: string): VipRoleOwner | null {
    const row = (rowsOfGuild.all(guildId) as VipRow[]).find((candidate) => candidate.role_id === roleId);
    return row ? { userId: row.user_id, roleId: row.role_id } : null;
}

export type VipSaveAction = 'create' | 'delete' | 'color' | 'image';
export type VipSaveDetail = 'created' | 'deleted' | 'modified' | 'removed';

const SAVE_RULES: Record<VipSaveAction, { limit: number; windowMs: number }> = {
    create: { limit: 1, windowMs: 5 * 60_000 },
    delete: { limit: 1, windowMs: 5 * 60_000 },
    color: { limit: 5, windowMs: 60_000 },
    image: { limit: 3, windowMs: 60_000 },
};

export class VipSaveLimitError extends Error {
    constructor(readonly action: VipSaveAction, readonly retryAt: number) {
        super(`Limite de sauvegardes atteinte pour l’action ${action}.`);
        this.name = 'VipSaveLimitError';
    }
}

export interface VipSaveRecord {
    id: number;
    action: VipSaveAction;
    detail: VipSaveDetail;
    savedAt: number;
}

export interface VipSaveUsage {
    action: VipSaveAction;
    used: number;
    limit: number;
    windowMs: number;
    retryAt: number | null;
}

const recentSaves = db.prepare(`
    SELECT saved_at FROM vip_role_saves
    WHERE guild_id = ? AND user_id = ? AND action = ? AND saved_at > ?
    ORDER BY saved_at ASC, id ASC
`);
const insertSave = db.prepare(`
    INSERT INTO vip_role_saves (guild_id, user_id, action, detail, saved_at)
    VALUES (?, ?, ?, ?, ?)
`);
const findSave = db.prepare('SELECT guild_id, user_id, action FROM vip_role_saves WHERE id = ?');
const finishSave = db.prepare('UPDATE vip_role_saves SET completed = 1 WHERE id = ?');
const cancelSave = db.prepare('DELETE FROM vip_role_saves WHERE id = ? AND completed = 0');
const trimSaves = db.prepare(`
    DELETE FROM vip_role_saves
    WHERE guild_id = ? AND user_id = ? AND action = ? AND completed = 1
      AND id NOT IN (
          SELECT id FROM vip_role_saves
          WHERE guild_id = ? AND user_id = ? AND action = ? AND completed = 1
          ORDER BY saved_at DESC, id DESC LIMIT ?
      )
`);
const getSaveHistory = db.prepare(`
    SELECT id, action, detail, saved_at AS savedAt FROM vip_role_saves
    WHERE guild_id = ? AND user_id = ? AND action = ? AND completed = 1
    ORDER BY saved_at DESC, id DESC LIMIT 4
`);

const reserveSaveTransaction = db.transaction((
    guildId: string, userId: string, action: VipSaveAction, detail: VipSaveDetail, now: number,
): number => {
    const rule = SAVE_RULES[action];
    const active = recentSaves.all(guildId, userId, action, now - rule.windowMs) as Array<{ saved_at: number }>;
    if (active.length >= rule.limit) {
        throw new VipSaveLimitError(action, active[0].saved_at + rule.windowMs);
    }
    return Number(insertSave.run(guildId, userId, action, detail, now).lastInsertRowid);
});

const completeSaveTransaction = db.transaction((id: number): void => {
    const row = findSave.get(id) as { guild_id: string; user_id: string; action: VipSaveAction } | undefined;
    if (!row) return;
    finishSave.run(id);
    const keep = Math.max(4, SAVE_RULES[row.action].limit);
    trimSaves.run(row.guild_id, row.user_id, row.action, row.guild_id, row.user_id, row.action, keep);
});

export function reserveVipSave(
    guildId: string, userId: string, action: VipSaveAction, detail: VipSaveDetail, now = Date.now(),
): number {
    return reserveSaveTransaction(guildId, userId, action, detail, now);
}

export function completeVipSave(id: number): void {
    completeSaveTransaction(id);
}

export function cancelVipSave(id: number): void {
    cancelSave.run(id);
}

export function vipSaveHistory(guildId: string, userId: string, action: VipSaveAction): VipSaveRecord[] {
    return getSaveHistory.all(guildId, userId, action) as VipSaveRecord[];
}

export function vipSaveUsage(guildId: string, userId: string, now = Date.now()): VipSaveUsage[] {
    return (Object.keys(SAVE_RULES) as VipSaveAction[]).map((action) => {
        const rule = SAVE_RULES[action];
        const active = recentSaves.all(guildId, userId, action, now - rule.windowMs) as Array<{ saved_at: number }>;
        return {
            action,
            used: active.length,
            limit: rule.limit,
            windowMs: rule.windowMs,
            retryAt: active.length >= rule.limit ? active[0].saved_at + rule.windowMs : null,
        };
    });
}

export async function withVipSave<T>(
    guildId: string, userId: string, action: VipSaveAction, detail: VipSaveDetail, save: () => Promise<T>,
): Promise<T> {
    const id = reserveVipSave(guildId, userId, action, detail);
    try {
        const result = await save();
        if (result === false || result === null) cancelVipSave(id);
        else completeVipSave(id);
        return result;
    } catch (e) {
        cancelVipSave(id);
        throw e;
    }
}

// ───────────── Lecture ─────────────
export async function fetchVipRole(guild: Guild, userId: string): Promise<Role | null> {
    const row = selectRow.get(guild.id, userId) as VipRow | undefined;
    if (!row) return null;
    const role = guild.roles.cache.get(row.role_id) ?? (await guild.roles.fetch(row.role_id).catch(() => null));
    if (!role) { deleteRow.run(guild.id, userId); return null; }
    return role;
}

export interface VipView {
    exists: boolean;
    name: string | null;
    primary: number | null;
    secondary: number | null;
    iconUrl: string | null;
    emoji: string | null;
    canIcon: boolean;
    canGradient: boolean;
}

export function viewOf(guild: Guild, role: Role | null): VipView {
    return {
        exists: !!role,
        name: role?.name ?? null,
        primary: role && role.colors.primaryColor ? role.colors.primaryColor : null,
        secondary: role?.colors.secondaryColor ?? null,
        iconUrl: role?.iconURL({ extension: 'png', size: 256 }) ?? null,
        emoji: role?.unicodeEmoji ?? null,
        canIcon: guild.features.includes(GuildFeature.RoleIcons),
        canGradient: guild.features.includes(GuildFeature.EnhancedRoleColors),
    };
}

// ───────────── Écriture ─────────────
const reasonOf = (member: GuildMember): string => `Rôle VIP — ${member.user.tag}`;
const cleanName = (raw: string | undefined | null): string | null => {
    const n = String(raw ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
    return n || null;
};

/**
 * Un nom de rôle VIP ne doit jamais imiter un autre rôle : l'attribution des rôles de rang / de Noël se fait PAR NOM
 * (services/roles.ts) et un nom identique à « Modérateur » prêterait à confusion. Exception : son propre rôle.
 */
export function assertNameAllowed(guild: Guild, name: string, ownRoleId?: string): void {
    const lower = name.toLowerCase();
    const reserved = new Set([...RANKS.map((r) => r.name), env.noelRoleStar, env.noelRoleKing, 'everyone', '@everyone', '@here', 'here'].map((n) => n.toLowerCase()));
    if (reserved.has(lower)) throw new Error('Ce nom est réservé (rang, événement ou mention). Choisis-en un autre.');
    const clash = guild.roles.cache.find((r) => r.id !== ownRoleId && r.name.toLowerCase() === lower);
    if (clash) throw new Error('Un autre rôle du serveur porte déjà ce nom. Choisis-en un autre.');
}

/** Nom par défaut (pseudo) ; suffixé « (VIP) » s'il entre en collision avec un rôle existant. */
function defaultName(member: GuildMember): string {
    const base = cleanName(member.displayName) ?? member.user.username;
    try { assertNameAllowed(member.guild, base); return base; } catch { return `${base.slice(0, 90)} (VIP)`; }
}

async function placeRole(role: Role): Promise<void> {
    const guild = role.guild;
    const anchorId = env.vipRoleAnchorId ?? guild.roles.premiumSubscriberRole?.id ?? DEFAULT_BOOSTER_ROLE_ID;
    const anchor = guild.roles.cache.get(anchorId) ?? (await guild.roles.fetch(anchorId).catch(() => null));
    if (!anchor) return;
    await role.setPosition(anchor.position + 1, { reason: 'Rôle VIP — placé au-dessus du rôle booster' })
        .catch((e: Error) => logger.warn(`[vip-role] positionnement impossible (le rôle du bot doit être au-dessus) : ${e.message}`));
}

/** Retourne le rôle du booster, le crée au besoin (nom par défaut = pseudo). */
export async function ensureRole(member: GuildMember, desiredName?: string): Promise<Role> {
    const existing = await fetchVipRole(member.guild, member.id);
    if (existing) {
        if (!member.roles.cache.has(existing.id)) await member.roles.add(existing, reasonOf(member));
        return existing;
    }
    const wanted = cleanName(desiredName);
    if (wanted) assertNameAllowed(member.guild, wanted);
    const role = await withVipSave(member.guild.id, member.id, 'create', 'created', async () => {
        const created = await member.guild.roles.create({
            name: wanted ?? defaultName(member),
            permissions: [], mentionable: false, hoist: false, reason: reasonOf(member),
        });
        insertRow.run(member.guild.id, member.id, created.id, Date.now());
        return created;
    });
    await placeRole(role);
    await member.roles.add(role, reasonOf(member));
    return role;
}

export async function applyName(member: GuildMember, name: string): Promise<Role> {
    const clean = cleanName(name);
    if (!clean) throw new Error('Le nom ne peut pas être vide.');
    const existing = await fetchVipRole(member.guild, member.id);
    if (!existing) return ensureRole(member, clean);
    if (existing.name === clean) return existing;
    assertNameAllowed(member.guild, clean, existing.id);
    return existing.setName(clean, reasonOf(member));
}

export interface ColorResult { role: Role; note: string | null }

export async function applyColors(member: GuildMember, primaryRaw: number | null, secondaryRaw: number | null): Promise<ColorResult | null> {
    const norm = normalizeColors(primaryRaw, secondaryRaw);
    if (!norm) return null;
    const role = await ensureRole(member);
    let secondary = norm.secondary;
    let note: string | null = null;
    if (secondary !== null && !member.guild.features.includes(GuildFeature.EnhancedRoleColors)) {
        secondary = null;
        note = 'Les dégradés ne sont pas encore débloqués sur ce serveur : seule la couleur primaire a été appliquée.';
    } else if (secondaryRaw !== null && primaryRaw === null) {
        note = 'Tu n’as choisi que la couleur secondaire : elle est devenue la couleur primaire.';
    }
    await role.edit({
        colors: { primaryColor: avoidZero(norm.primary), secondaryColor: secondary === null ? null : avoidZero(secondary), tertiaryColor: null },
        reason: reasonOf(member),
    });
    return { role, note };
}

export async function removeColors(member: GuildMember): Promise<boolean> {
    const role = await fetchVipRole(member.guild, member.id);
    if (!role) return false;
    await role.edit({ colors: { primaryColor: 0, secondaryColor: null, tertiaryColor: null }, reason: reasonOf(member) });
    return true;
}

/** Applique une image : recompressée en JPEG si elle dépasse la limite Discord (256 Ko). */
export async function applyIcon(member: GuildMember, image: Buffer): Promise<Role> {
    if (!member.guild.features.includes(GuildFeature.RoleIcons)) throw new Error('Les icônes de rôle ne sont pas débloquées sur ce serveur (boost niveau 2 requis).');
    const role = await ensureRole(member);
    const data = image.length > ICON_LIMIT_KO * 1024 ? await compressForRoleIcon(image, ICON_LIMIT_KO) : image;
    return role.setIcon(data, reasonOf(member));
}

export async function removeIcon(member: GuildMember): Promise<boolean> {
    const role = await fetchVipRole(member.guild, member.id);
    if (!role) return false;
    await role.setIcon(null, reasonOf(member));
    if (role.unicodeEmoji) await role.setUnicodeEmoji(null, reasonOf(member));
    return true;
}

export async function deleteVipRole(guild: Guild, userId: string, reason: string): Promise<boolean> {
    const role = await fetchVipRole(guild, userId);
    if (!role) { deleteRow.run(guild.id, userId); return false; }
    await role.delete(reason);
    deleteRow.run(guild.id, userId);
    return true;
}

/** Assignation admin d'un rôle choisi : ne consomme aucun des quotas de sauvegarde publics. */
export async function assignVipRole(member: GuildMember, role: Role, reason: string): Promise<void> {
    const guild = member.guild;
    const currentRole = await fetchVipRole(guild, member.id);

    if (currentRole?.id === role.id) return;

    for (const otherMember of role.members.values()) {
        if (otherMember.id !== member.id) {
            await otherMember.roles.remove(role, reason);
        }
    }

    if (currentRole && currentRole.id !== role.id) {
        await currentRole.delete(reason);
    }
    if (!member.roles.cache.has(role.id)) await member.roles.add(role, reason);

    deleteRoleOwners.run(guild.id, role.id);
    deleteRow.run(guild.id, member.id);
    insertRow.run(guild.id, member.id, role.id, Date.now());
}

export async function deleteVipRoleById(guild: Guild, role: Role, reason: string): Promise<void> {
    const owner = vipRoleOwner(guild.id, role.id);
    await role.delete(reason);
    if (owner) deleteRow.run(guild.id, owner.userId);
}

// ───────────── Nettoyage automatique ─────────────
/** Un booster qui arrête de booster perd son rôle VIP (et le rôle est supprimé). */
export async function handleMemberUpdate(member: GuildMember): Promise<void> {
    if (isBooster(member)) return;
    if (!selectRow.get(member.guild.id, member.id)) return;
    if (await deleteVipRole(member.guild, member.id, 'Rôle VIP — le membre ne booste plus')) logger.info(`[vip-role] rôle VIP supprimé (boost terminé) : ${member.user.tag}`);
}

export async function handleMemberLeft(guild: Guild, userId: string): Promise<void> {
    if (await deleteVipRole(guild, userId, 'Rôle VIP — le membre a quitté le serveur')) logger.info(`[vip-role] rôle VIP supprimé (départ) : ${userId}`);
}

/** Au démarrage : rattrape les boosts terminés / départs survenus quand le bot était éteint. */
export async function syncVipRoles(client: Client): Promise<void> {
    for (const gid of targetGuildIds(client)) {
        const guild = client.guilds.cache.get(gid);
        if (!guild) continue;
        for (const row of rowsOfGuild.all(gid) as VipRow[]) {
            const member = await guild.members.fetch(row.user_id).catch(() => null);
            if (!member) await handleMemberLeft(guild, row.user_id);
            else await handleMemberUpdate(member);
        }
    }
}