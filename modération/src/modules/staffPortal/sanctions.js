'use strict';
/**
 * Sanctions : container stylisé (Components V2) + fil de preuves + synchronisation portail.
 * Les sanctions déjà enregistrées par le portail ne disparaissent JAMAIS, même si le message est supprimé.
 */
const {
    ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
    MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags,
} = require('discord.js');
const cfg = require('./config');
const { db } = require('./db');
const portal = require('./portalClient');

const TYPES = {
    Warn: { label: 'Avertissement', emoji: '⚠️', color: 0xe9b86c },
    'Time Out': { label: 'Mute (time out)', emoji: '🔇', color: 0x83b4f2 },
    Kick: { label: 'Expulsion', emoji: '👢', color: 0xe47c7c },
    Ban: { label: 'Bannissement', emoji: '🔨', color: 0xd62828 },
};

let ctx = { dbManager: null, client: null };
function setContext(next) { ctx = { ...ctx, ...next }; }

const insMsg = db.prepare('INSERT OR REPLACE INTO sanction_msgs (message_id, sanction_id) VALUES (?, ?)');
const insThread = db.prepare('INSERT OR REPLACE INTO sanction_threads (thread_id, sanction_id) VALUES (?, ?)');
const msgToSanction = db.prepare('SELECT sanction_id FROM sanction_msgs WHERE message_id = ?');
const threadToSanction = db.prepare('SELECT sanction_id FROM sanction_threads WHERE thread_id = ?');
const sanctionThread = db.prepare('SELECT thread_id FROM sanction_threads WHERE sanction_id = ?');

const txt = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3900));
const sep = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true);
const messageUrl = (guildId, channelId, messageId) => `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
const sqlRun = (sql, params) => new Promise((resolve) => ctx.dbManager.getSanctionsDb().run(sql, params, function cb(err) { resolve(err ? null : this); }));
const sqlGet = (sql, params) => new Promise((resolve) => ctx.dbManager.getSanctionsDb().get(sql, params, (err, row) => resolve(err ? null : row)));

function buildContainer({ sanctionId, type, targetUser, moderatorUser, reason, durationLabel, expiresAt, proofName, spoiler, note }) {
    const meta = TYPES[type] || { label: type, emoji: '🛡️', color: 0x1b1725 };
    const lines = [
        `**Membre :** <@${targetUser.id}> · \`${targetUser.tag || targetUser.username}\` (${targetUser.id})`,
        `**Modérateur :** <@${moderatorUser.id}>`,
        `**Raison :** ${String(reason || 'Aucune raison spécifiée').slice(0, 900)}`,
    ];
    if (durationLabel) lines.push(`**Durée :** ${durationLabel}`);
    if (expiresAt) { const ts = Math.floor(expiresAt.getTime() / 1000); lines.push(`**Fin :** <t:${ts}:F> (<t:${ts}:R>)`); }
    const container = new ContainerBuilder()
        .setAccentColor(meta.color)
        .addTextDisplayComponents(txt(`## ${meta.emoji} ${meta.label} · #${sanctionId}`))
        .addSeparatorComponents(sep())
        .addTextDisplayComponents(txt(lines.join('\n')));
    if (proofName) {
        container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${proofName}`).setSpoiler(Boolean(spoiler))));
    }
    if (note) container.addTextDisplayComponents(txt(`-# ${note}`));
    container.addSeparatorComponents(sep()).addTextDisplayComponents(txt(`-# Sanction #${sanctionId} · <t:${Math.floor(Date.now() / 1000)}:f>`));
    return container;
}

/**
 * Publie une sanction : container dans le salon de logs, fil de preuves rattaché, événement vers le portail.
 * @returns {Promise<{ message: import('discord.js').Message|null, thread: import('discord.js').ThreadChannel|null }>}
 */
async function publish({ guild, sanctionId, type, targetUser, moderatorUser, reason, durationLabel = null, expiresAt = null, proof = null, spoiler = false, note = null }) {
    const channel = guild.channels.cache.get(cfg.SANCTION_CHANNEL_ID) || await guild.channels.fetch(cfg.SANCTION_CHANNEL_ID).catch(() => null);
    let sent = null;
    let thread = null;
    const proofOk = Boolean(proof?.contentType?.startsWith('image/'));
    const proofName = proofOk ? (spoiler ? `SPOILER_${proof.name}` : proof.name) : null;
    const warning = proof && !proofOk ? '⚠️ Preuve non acceptée (captures d’écran uniquement).' : null;

    if (channel?.isTextBased()) {
        const container = buildContainer({
            sanctionId, type, targetUser, moderatorUser, reason, durationLabel, expiresAt, proofName, spoiler,
            note: [note, warning].filter(Boolean).join(' · ') || null,
        });
        sent = await channel.send({
            components: [container],
            flags: MessageFlags.IsComponentsV2,
            files: proofOk ? [{ attachment: proof.url, name: proofName }] : [],
            allowedMentions: { parse: [] },
        }).catch((e) => { console.error('[StaffPortal] Envoi du container de sanction:', e.message); return null; });
    }

    if (sent) {
        insMsg.run(sent.id, sanctionId);
        // Fil de preuves rattaché au message (pas pour les sanctions automatiques du bot).
        if (!moderatorUser.bot) {
            thread = await sent.startThread({
                name: `Preuves · #${sanctionId} · ${(targetUser.username || targetUser.id)}`.slice(0, 100),
                autoArchiveDuration: 10080,
                reason: `Fil de preuves de la sanction #${sanctionId}`,
            }).catch((e) => { console.warn('[StaffPortal] Création du fil impossible:', e.message); return null; });
        }
        if (thread) {
            insThread.run(thread.id, sanctionId);
            const info = new ContainerBuilder().setAccentColor(0x1b1725)
                .addTextDisplayComponents(txt(`### 📎 Preuves de la sanction #${sanctionId}`))
                .addTextDisplayComponents(txt(`<@${moderatorUser.id}>, tu peux **ajouter tes preuves** (captures d’écran, vidéos, liens) directement dans ce fil.\nElles sont rattachées à la sanction et consultables depuis le BLZ Staff Portal.`));
            await thread.send({ components: [info], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: [moderatorUser.id] } }).catch(() => {});
        }
        await sqlRun('UPDATE sanctions SET log_message_id = ?, log_channel_id = ? WHERE id = ?', [sent.id, sent.channel.id, sanctionId]);
        if (thread) await sqlRun('UPDATE sanctions SET thread_id = ? WHERE id = ?', [thread.id, sanctionId]);
    }

    portal.enqueue({
        type: 'sanction.upsert',
        id: sanctionId,
        sanctionType: type,
        targetId: targetUser.id,
        targetName: targetUser.tag || targetUser.username,
        targetAvatar: targetUser.displayAvatarURL?.({ extension: 'png', size: 128 }) || null,
        moderatorId: moderatorUser.id,
        moderatorName: moderatorUser.tag || moderatorUser.username,
        reason,
        durationLabel,
        createdAt: Date.now(),
        expiresAt: expiresAt ? expiresAt.getTime() : null,
        messageUrl: sent ? messageUrl(guild.id, sent.channel.id, sent.id) : null,
        messageId: sent?.id || null,
        channelId: sent?.channel.id || null,
        threadId: thread?.id || null,
        threadUrl: thread ? `https://discord.com/channels/${guild.id}/${thread.id}` : null,
    });
    // Preuve jointe directement à la commande (/ban preuve:…, /mute preuve:…).
    if (sent && proofOk) {
        const att = sent.attachments.first();
        portal.enqueue({
            type: 'sanction.proof', sanctionId, proofId: `init-${sanctionId}`, authorId: moderatorUser.id,
            authorName: moderatorUser.tag || moderatorUser.username,
            messageUrl: messageUrl(guild.id, sent.channel.id, sent.id), content: null,
            attachments: att ? [{ url: att.url, name: att.name, contentType: att.contentType }] : [], createdAt: Date.now(),
        });
    }
    return { message: sent, thread };
}

/** Relit une sanction depuis la base du bot et la renvoie au portail (modification de raison, sanction secondaire…). */
async function resync(sanctionId) {
    if (!portal.enabled() || !ctx.dbManager) return;
    const row = await sqlGet('SELECT * FROM sanctions WHERE id = ?', [sanctionId]);
    if (!row) return;
    const resolveUser = async (id) => ctx.client?.users.cache.get(id) || (await ctx.client?.users.fetch(id).catch(() => null)) || null;
    const [target, moderator] = await Promise.all([resolveUser(row.userId), resolveUser(row.moderatorId)]);
    const t = (type) => (['Warn', 'Time Out', 'Kick', 'Ban'].includes(type) ? type : 'Time Out');
    portal.enqueue({
        type: 'sanction.upsert', id: row.id, sanctionType: t(row.type), targetId: row.userId,
        targetName: target?.tag || target?.username || null, moderatorId: row.moderatorId,
        moderatorName: moderator?.tag || moderator?.username || null, reason: row.reason,
        durationLabel: row.duration || null, createdAt: row.date, expiresAt: row.expires_at || null,
        messageUrl: row.log_channel_id && row.log_message_id ? messageUrl(cfg.GUILD_ID, row.log_channel_id, row.log_message_id) : null,
        messageId: row.log_message_id || null, channelId: row.log_channel_id || null,
        threadId: sanctionThread.get(row.id)?.thread_id || null,
    });
}

const markDeleted = (sanctionId, reason = 'command') => portal.enqueue({ type: 'sanction.deleted', id: Number(sanctionId), reason, at: Date.now() });

/** Envoie l'historique existant au portail (une seule fois, sans appels API Discord). */
async function backfillOnce(kv) {
    if (!portal.enabled() || !ctx.dbManager || kv.get('sanctions_backfill') === '1') return 0;
    const rows = await new Promise((resolve) => ctx.dbManager.getSanctionsDb().all('SELECT id FROM sanctions ORDER BY id', [], (e, r) => resolve(e ? [] : r)));
    const cache = ctx.client?.users.cache;
    for (const { id } of rows) {
        const row = await sqlGet('SELECT * FROM sanctions WHERE id = ?', [id]);
        if (!row) continue;
        const target = cache?.get(row.userId); const moderator = cache?.get(row.moderatorId);
        portal.enqueue({
            type: 'sanction.upsert', id: row.id, sanctionType: ['Warn', 'Time Out', 'Kick', 'Ban'].includes(row.type) ? row.type : 'Time Out',
            targetId: row.userId, targetName: target?.tag || null, moderatorId: row.moderatorId, moderatorName: moderator?.tag || null,
            reason: row.reason, durationLabel: row.duration || null, createdAt: row.date, expiresAt: row.expires_at || null,
            messageUrl: row.log_channel_id && row.log_message_id ? messageUrl(cfg.GUILD_ID, row.log_channel_id, row.log_message_id) : null,
            messageId: row.log_message_id || null, channelId: row.log_channel_id || null,
        });
        if (row.pendingDeletion) markDeleted(row.id, 'command');
    }
    kv.set('sanctions_backfill', '1');
    console.log(`[StaffPortal] Historique : ${rows.length} sanction(s) envoyée(s) au portail.`);
    return rows.length;
}

function install(client, dbManager) {
    setContext({ client, dbManager });
    // Ajoute la colonne du fil si besoin (migration silencieuse).
    dbManager.getSanctionsDb().run('ALTER TABLE sanctions ADD COLUMN thread_id TEXT', () => {});

    // Preuves : tout message posté dans le fil de preuves est rattaché à la sanction.
    client.on('messageCreate', (message) => {
        try {
            if (!message.guild || message.author?.bot || !message.channel?.isThread?.()) return;
            const link = threadToSanction.get(message.channel.id);
            if (!link) return;
            const attachments = [...message.attachments.values()].slice(0, 10).map((a) => ({ url: a.url, name: a.name, contentType: a.contentType }));
            if (!message.content && !attachments.length) return;
            portal.enqueue({
                type: 'sanction.proof', sanctionId: link.sanction_id, proofId: message.id, authorId: message.author.id,
                authorName: message.author.tag || message.author.username, messageUrl: message.url,
                content: message.content?.slice(0, 1500) || null, attachments, createdAt: message.createdTimestamp,
            });
        } catch (e) { console.error('[StaffPortal] preuve:', e.message); }
    });

    // Message de sanction supprimé sur Discord : la sanction reste dans le portail.
    const onDelete = (message) => {
        const link = msgToSanction.get(message.id);
        if (link) markDeleted(link.sanction_id, 'discord_message');
    };
    client.on('messageDelete', onDelete);
    client.on('messageDeleteBulk', (messages) => messages.forEach(onDelete));
}

module.exports = { setContext, publish, resync, markDeleted, backfillOnce, install, TYPES };
