'use strict';
/** Collecte des statistiques staff : messages, vocal, tickets gérés / interagis, cycle de vie des tickets. */
const cfg = require('./config');
const { db } = require('./db');
const portal = require('./portalClient');
const ranks = require('./ranks');

const HOUR = 3600_000;
const bucketOf = (t) => Math.floor(t / HOUR) * HOUR;

const addMessage = db.prepare('INSERT INTO stat_messages (user_id, bucket, count, dirty) VALUES (?, ?, 1, 1) ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1, dirty = 1');
const addVoice = db.prepare('INSERT INTO stat_voice (user_id, bucket, seconds, dirty) VALUES (?, ?, ?, 1) ON CONFLICT(user_id, bucket) DO UPDATE SET seconds = seconds + excluded.seconds, dirty = 1');
const bumpTicket = db.prepare(`INSERT INTO ticket_act (ticket_id, user_id, handled_at, interacted_at, public_messages, thread_messages, dirty)
  VALUES (@ticket, @user, @handled, @interacted, @pub, @thr, 1)
  ON CONFLICT(ticket_id, user_id) DO UPDATE SET
    handled_at = COALESCE(ticket_act.handled_at, excluded.handled_at),
    interacted_at = COALESCE(ticket_act.interacted_at, excluded.interacted_at),
    public_messages = ticket_act.public_messages + excluded.public_messages,
    thread_messages = ticket_act.thread_messages + excluded.thread_messages, dirty = 1`);

// ---------- Vocal ----------
const voice = new Map(); // userId -> { since, channelId, afk }

function credit(userId, upTo = Date.now()) {
    const entry = voice.get(userId);
    if (!entry) return;
    let from = entry.since;
    entry.since = upTo;
    if (entry.afk) return;
    while (from < upTo) {
        const bucket = bucketOf(from);
        const end = Math.min(upTo, bucket + HOUR);
        const seconds = Math.round((end - from) / 1000);
        if (seconds > 0) addVoice.run(userId, bucket, seconds);
        from = end;
    }
}

function trackVoice(member, channelId) {
    if (!member || member.user.bot || !ranks.isStaffId(member.id)) return;
    if (voice.has(member.id)) credit(member.id);
    if (!channelId) { voice.delete(member.id); return; }
    voice.set(member.id, { since: Date.now(), channelId, afk: channelId === member.guild.afkChannelId });
}

// ---------- Tickets ----------
function ticketModule() {
    try { return require('../tickets'); } catch { return null; }
}

function onTicketMessage(message) {
    const tickets = ticketModule();
    if (!tickets?.findOpenTicketByAnyChannelId) return;
    const inThread = message.channel.isThread?.();
    const channelId = inThread ? message.channel.parentId : message.channel.id;
    const found = tickets.findOpenTicketByAnyChannelId(channelId);
    if (!found) return;
    const now = Date.now();
    // Salon public (membre + staff) => « géré » ; message dans le fil => « interagi ».
    // Un ticket géré compte aussi comme interagi (interacted_at ⊇ handled_at).
    bumpTicket.run({
        ticket: String(found.ticketId), user: message.author.id,
        handled: inThread ? null : now, interacted: now,
        pub: inThread ? 0 : 1, thr: inThread ? 1 : 0,
    });
}

function install(client) {
    client.on('messageCreate', (message) => {
        try {
            if (!message.guild || message.guild.id !== cfg.GUILD_ID || message.author.bot) return;
            if (!ranks.isStaffId(message.author.id)) return;
            addMessage.run(message.author.id, bucketOf(Date.now()));
            onTicketMessage(message);
        } catch (e) { console.error('[StaffPortal] stats message:', e.message); }
    });

    client.on('voiceStateUpdate', (oldState, newState) => {
        try {
            if (newState.guild.id !== cfg.GUILD_ID) return;
            if (oldState.channelId === newState.channelId) return;
            trackVoice(newState.member || oldState.member, newState.channelId);
        } catch (e) { console.error('[StaffPortal] stats vocal:', e.message); }
    });

    setInterval(() => { for (const id of voice.keys()) credit(id); }, 30_000).unref?.();

    // Cycle de vie des tickets (ouverts / fermés) pour les statistiques globales.
    const tickets = ticketModule();
    tickets?.events?.on('created', (t) => portal.enqueue({ type: 'ticket.upsert', ticketId: t.ticketId, openerId: t.ownerId, ticketType: t.ticketType || null, openedAt: t.createdAt }));
    tickets?.events?.on('closed', (t) => portal.enqueue({ type: 'ticket.upsert', ticketId: t.ticketId, openerId: t.ownerId, ticketType: t.ticketType || null, openedAt: t.createdAt, closedAt: t.closedAt }));
}

/** Au démarrage : reprendre les sessions vocales en cours + envoyer les tickets existants (une fois). */
async function bootstrap(client, kv) {
    const guild = client.guilds.cache.get(cfg.GUILD_ID);
    guild?.voiceStates.cache.forEach((state) => trackVoice(state.member, state.channelId));
    const tickets = ticketModule();
    if (tickets?.getAllTickets && kv.get('tickets_backfill') !== '1') {
        for (const t of tickets.getAllTickets()) {
            portal.enqueue({ type: 'ticket.upsert', ticketId: t.ticketId, openerId: t.owner, ticketType: t.ticketType || null, openedAt: Date.parse(t.createdAt) || Date.now(), closedAt: t.closedAt ? Date.parse(t.closedAt) : null });
        }
        kv.set('tickets_backfill', '1');
    }
}

module.exports = { install, bootstrap, credit };
