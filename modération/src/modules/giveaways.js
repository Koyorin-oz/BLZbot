'use strict';

const crypto = require('crypto');
const path = require('path');
const Database = require('better-sqlite3');
const {
    buildEntriesMessage,
    buildEphemeralNotice,
    buildGiveawayMessage,
    buildLeaveConfirmation,
    buildResultAnnouncement,
} = require('../utils/giveaway-presentation');

const database = new Database(
    process.env.BLZ_GIVEAWAYS_DB_PATH || path.resolve(__dirname, '../../giveaways.db'),
);
database.pragma('journal_mode = WAL');
database.exec(`
    CREATE TABLE IF NOT EXISTS giveaways (
        id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL UNIQUE,
        host_type TEXT NOT NULL,
        host_id TEXT,
        reward TEXT NOT NULL,
        ends_at INTEGER NOT NULL,
        winner_count INTEGER NOT NULL,
        role_id TEXT,
        image_name TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        winner_ids TEXT,
        result_message_id TEXT
    );
    CREATE TABLE IF NOT EXISTS giveaway_entries (
        giveaway_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (giveaway_id, user_id),
        FOREIGN KEY (giveaway_id) REFERENCES giveaways(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_giveaways_status_end ON giveaways(status, ends_at);
`);

const insertGiveaway = database.prepare(`
    INSERT INTO giveaways (
        id, guild_id, channel_id, message_id, host_type, host_id, reward,
        ends_at, winner_count, role_id, image_name, status
    ) VALUES (
        @id, @guild_id, @channel_id, @message_id, @host_type, @host_id, @reward,
        @ends_at, @winner_count, @role_id, @image_name, 'active'
    )
`);
const getGiveawayById = database.prepare('SELECT * FROM giveaways WHERE id = ?');
const getGiveawayByMessage = database.prepare(
    'SELECT * FROM giveaways WHERE message_id = ? AND guild_id = ?',
);
const countEntries = database.prepare(
    'SELECT COUNT(*) AS count FROM giveaway_entries WHERE giveaway_id = ?',
);
const getEntries = database.prepare(
    'SELECT user_id, joined_at FROM giveaway_entries WHERE giveaway_id = ? ORDER BY joined_at, user_id',
);
const activeGiveaways = database.prepare(
    "SELECT * FROM giveaways WHERE status IN ('active', 'ending') ORDER BY ends_at",
);
const hasEntry = database.prepare(
    'SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?',
);
const addEntry = database.prepare(
    'INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id, joined_at) VALUES (?, ?, ?)',
);
const removeEntry = database.prepare(
    'DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?',
);
const updateStatus = database.prepare('UPDATE giveaways SET status = ? WHERE id = ?');
const updateResultMessage = database.prepare(
    'UPDATE giveaways SET result_message_id = ? WHERE id = ?',
);
const setEnding = database.prepare(
    "UPDATE giveaways SET status = 'ending', winner_ids = ? WHERE id = ? AND status = 'active'",
);
const saveWinnersTransaction = database.transaction((giveawayId, winnerCount) => {
    const current = getGiveawayById.get(giveawayId);
    if (!current || current.status !== 'active') return current;

    const entrants = getEntries.all(giveawayId).map((entry) => entry.user_id);
    for (let index = entrants.length - 1; index > 0; index--) {
        const swapIndex = crypto.randomInt(index + 1);
        [entrants[index], entrants[swapIndex]] = [entrants[swapIndex], entrants[index]];
    }
    const winners = entrants.slice(0, winnerCount);
    setEnding.run(JSON.stringify(winners), giveawayId);
    return getGiveawayById.get(giveawayId);
});

const completionTasks = new Map();
const consumedConfirmations = new Set();
let clientInstance = null;
let ticker = null;
let tickRunning = false;

function getCount(giveawayId) {
    return countEntries.get(giveawayId).count;
}

function getGiveawayImageUrl(giveaway) {
    return giveaway.image_name ? `attachment://${giveaway.image_name}` : undefined;
}

function recordGiveaway(giveaway) {
    insertGiveaway.run(giveaway);
    return getGiveawayById.get(giveaway.id);
}

function getEntryList(giveawayId) {
    return getEntries.all(giveawayId);
}

function drawEntrants(giveaway) {
    if (!giveaway) return null;
    const current = getGiveawayById.get(giveaway.id);
    if (!current) return null;
    if (current.status === 'active') {
        return saveWinnersTransaction(current.id, current.winner_count);
    }
    return current;
}

async function fetchChannel(client, giveaway) {
    const channel = await client.channels.fetch(giveaway.channel_id);
    if (!channel || !channel.isTextBased() || channel.guildId !== giveaway.guild_id) {
        throw new Error(`Salon du giveaway ${giveaway.id} introuvable ou invalide.`);
    }
    return channel;
}

async function fetchGiveawayMessage(client, giveaway) {
    const channel = await fetchChannel(client, giveaway);
    try {
        return await channel.messages.fetch(giveaway.message_id);
    } catch (error) {
        if (error?.code === 10008) return null;
        throw error;
    }
}

async function refreshGiveawayMessage(client, giveaway) {
    const message = await fetchGiveawayMessage(client, giveaway);
    if (!message) {
        updateStatus.run('cancelled', giveaway.id);
        console.warn(`[Giveaway] Message ${giveaway.message_id} supprimé; giveaway ${giveaway.id} annulé.`);
        return false;
    }
    await message.edit(buildGiveawayMessage(giveaway, getCount(giveaway.id), {
        imageUrl: getGiveawayImageUrl(giveaway),
    }));
    return true;
}

async function completeGiveaway(giveawayId, client) {
    const found = getGiveawayById.get(giveawayId);
    if (!found) return null;
    const giveaway = drawEntrants(found);
    if (!giveaway || giveaway.status === 'ended' || giveaway.status === 'cancelled') return giveaway;

    const sourceMessage = await fetchGiveawayMessage(client, giveaway);
    if (!sourceMessage) {
        updateStatus.run('cancelled', giveaway.id);
        console.warn(`[Giveaway] Message ${giveaway.message_id} supprimé avant le tirage; giveaway annulé.`);
        return null;
    }

    const channel = await fetchChannel(client, giveaway);
    const winnerIds = JSON.parse(giveaway.winner_ids || '[]');
    let resultMessage = null;
    if (giveaway.result_message_id) {
        try {
            resultMessage = await channel.messages.fetch(giveaway.result_message_id);
        } catch (error) {
            if (error?.code !== 10008) throw error;
        }
    }
    if (!resultMessage) {
        resultMessage = await channel.send(buildResultAnnouncement(giveaway, winnerIds));
        updateResultMessage.run(resultMessage.id, giveaway.id);
    }

    await sourceMessage.edit(buildGiveawayMessage(giveaway, getCount(giveaway.id), {
        ended: true,
        imageUrl: getGiveawayImageUrl(giveaway),
        resultUrl: resultMessage.url,
    }));
    updateStatus.run('ended', giveaway.id);
    return getGiveawayById.get(giveaway.id);
}

function finishGiveaway(giveawayId, client) {
    if (completionTasks.has(giveawayId)) return completionTasks.get(giveawayId);
    const task = completeGiveaway(giveawayId, client)
        .catch((error) => {
            console.error(`[Giveaway] Impossible de terminer ${giveawayId}:`, error);
            throw error;
        })
        .finally(() => completionTasks.delete(giveawayId));
    completionTasks.set(giveawayId, task);
    return task;
}

async function tick() {
    if (!clientInstance || tickRunning) return;
    tickRunning = true;
    try {
        for (const giveaway of activeGiveaways.all()) {
            try {
                if (giveaway.status === 'ending' || giveaway.ends_at <= Date.now()) {
                    await finishGiveaway(giveaway.id, clientInstance);
                } else {
                    await refreshGiveawayMessage(clientInstance, giveaway);
                }
            } catch (error) {
                console.error(`[Giveaway] Actualisation impossible pour ${giveaway.id}:`, error);
            }
        }
    } finally {
        tickRunning = false;
    }
}

function start(client) {
    clientInstance = client;
    if (ticker) return;
    ticker = setInterval(() => {
        tick().catch((error) => console.error('[Giveaway] Erreur du cycle de mise à jour:', error));
    }, 60_000);
    ticker.unref?.();
    tick().catch((error) => console.error('[Giveaway] Erreur de reprise au démarrage:', error));
}

function close() {
    if (ticker) clearInterval(ticker);
    ticker = null;
    database.close();
}

async function replyEphemeral(interaction, payload) {
    if (interaction.deferred || interaction.replied) {
        return interaction.followUp(payload);
    }
    return interaction.reply(payload);
}

async function showEntries(interaction, giveaway, page = 0, update = false) {
    const payload = buildEntriesMessage(
        giveaway,
        getEntryList(giveaway.id),
        page,
        interaction.user.id,
    );
    if (update) return interaction.update(payload);
    return interaction.reply(payload);
}

async function editSourceMessage(client, giveaway) {
    try {
        await refreshGiveawayMessage(client, giveaway);
    } catch (error) {
        console.error(`[Giveaway] Mise à jour du nombre de participations impossible (${giveaway.id}):`, error);
    }
}

async function beginLeaveConfirmation(interaction, giveaway) {
    const readyAt = Date.now() + 4_000;
    await interaction.reply(buildLeaveConfirmation(giveaway.id, 3, readyAt));
    const timer = setInterval(() => {
        const millisecondsLeft = readyAt - Date.now();
        const secondsLeft = millisecondsLeft > 0
            ? Math.max(0, Math.ceil(millisecondsLeft / 1000) - 1)
            : 0;
        interaction.editReply(buildLeaveConfirmation(giveaway.id, secondsLeft, readyAt))
            .catch((error) => console.error(`[Giveaway] Actualisation de la confirmation impossible (${giveaway.id}):`, error));
        if (millisecondsLeft <= 0) clearInterval(timer);
    }, 1_000);
}

async function handleJoin(interaction, giveaway, client) {
    if (giveaway.status !== 'active' || giveaway.ends_at <= Date.now()) {
        if (giveaway.status === 'active') await finishGiveaway(giveaway.id, client);
        return replyEphemeral(interaction, buildEphemeralNotice('Ce giveaway est terminé.'));
    }
    if (interaction.user.bot) {
        return replyEphemeral(interaction, buildEphemeralNotice('Les bots ne peuvent pas participer.'));
    }

    const member = await interaction.guild.members.fetch(interaction.user.id).catch((error) => {
        console.error(`[Giveaway] Impossible de vérifier ${interaction.user.id}:`, error);
        return null;
    });
    if (!member) {
        return replyEphemeral(interaction, buildEphemeralNotice('Impossible de vérifier ton accès au giveaway.'));
    }
    if (giveaway.role_id && !member.roles.cache.has(giveaway.role_id)) {
        return replyEphemeral(interaction, buildEphemeralNotice(
            `Tu dois posséder <@&${giveaway.role_id}> pour participer.`,
        ));
    }

    if (hasEntry.get(giveaway.id, interaction.user.id)) {
        return beginLeaveConfirmation(interaction, giveaway);
    }

    const currentGiveaway = getGiveawayById.get(giveaway.id);
    if (currentGiveaway?.status !== 'active' || currentGiveaway.ends_at <= Date.now()) {
        if (currentGiveaway?.status === 'active') await finishGiveaway(currentGiveaway.id, client);
        return replyEphemeral(interaction, buildEphemeralNotice('Ce giveaway est terminé.'));
    }

    const result = addEntry.run(giveaway.id, interaction.user.id, Date.now());
    if (!result.changes) {
        return replyEphemeral(interaction, buildEphemeralNotice('Tu participes déjà à ce giveaway.'));
    }
    await replyEphemeral(interaction, buildEphemeralNotice('✅ Ta participation est enregistrée.'));
    await editSourceMessage(client, giveaway);
}

async function handleEntries(interaction, giveaway, client) {
    if (giveaway.status === 'active' && giveaway.ends_at <= Date.now()) {
        await finishGiveaway(giveaway.id, client);
    }
    return showEntries(interaction, giveaway);
}

async function handleLeaveConfirm(interaction, giveaway, readyAt, client) {
    if (Date.now() < readyAt) {
        return interaction.reply({
            content: 'La confirmation n’est pas encore activée.',
            ephemeral: true,
        });
    }
    if (giveaway.status !== 'active' || giveaway.ends_at <= Date.now()) {
        return interaction.update(buildEphemeralNotice('Ce giveaway est terminé; ta participation ne peut plus être modifiée.'));
    }
    const confirmationKey = `${giveaway.id}:${interaction.user.id}:${readyAt}`;
    if (!Number.isSafeInteger(readyAt) || consumedConfirmations.has(confirmationKey)) {
        return interaction.update(buildEphemeralNotice('Cette confirmation a déjà été utilisée.'));
    }
    const currentGiveaway = getGiveawayById.get(giveaway.id);
    if (currentGiveaway?.status !== 'active' || currentGiveaway.ends_at <= Date.now()) {
        if (currentGiveaway?.status === 'active') await finishGiveaway(currentGiveaway.id, client);
        return interaction.update(buildEphemeralNotice('Ce giveaway est terminé; ta participation ne peut plus être modifiée.'));
    }
    consumedConfirmations.add(confirmationKey);
    setTimeout(() => consumedConfirmations.delete(confirmationKey), 120_000).unref?.();
    const result = removeEntry.run(giveaway.id, interaction.user.id);
    if (!result.changes) {
        return interaction.update(buildEphemeralNotice('Tu ne participes plus à ce giveaway.'));
    }
    await interaction.update(buildEphemeralNotice('Ta participation a été retirée.'));
    await editSourceMessage(client, giveaway);
}

async function handleComponent(interaction, client) {
    const [action, giveawayId, argument] = interaction.customId.split(':');
    const giveaway = getGiveawayById.get(giveawayId);
    if (!giveaway || giveaway.guild_id !== interaction.guildId) {
        return replyEphemeral(interaction, buildEphemeralNotice('Ce giveaway est introuvable.'));
    }

    switch (action) {
        case 'giveaway_join':
            return handleJoin(interaction, giveaway, client);
        case 'giveaway_entries':
            return handleEntries(interaction, giveaway, client);
        case 'giveaway_page':
            return showEntries(interaction, giveaway, Number.parseInt(argument, 10), true);
        case 'giveaway_leave_confirm':
            return handleLeaveConfirm(interaction, giveaway, Number(argument), client);
        case 'giveaway_leave_cancel':
            consumedConfirmations.add(`${giveaway.id}:${interaction.user.id}:${argument}`);
            return interaction.update(buildEphemeralNotice('Ta participation est conservée.'));
        default:
            return null;
    }
}

function findByMessageId(messageId, guildId) {
    return getGiveawayByMessage.get(messageId, guildId);
}

module.exports = {
    findByMessageId,
    finishGiveaway,
    getCount,
    getEntryList,
    getGiveawayById: (id) => getGiveawayById.get(id),
    getGiveawayImageUrl,
    handleComponent,
    recordGiveaway,
    start,
    close,
};
