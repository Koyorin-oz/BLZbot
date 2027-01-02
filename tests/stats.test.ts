import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const databaseDir = mkdtempSync(path.join(tmpdir(), 'blzbot-stats-'));
const previousInsiderMode = process.env.BLZ_INSIDER_MODE;
const previousDatabaseDir = process.env.BLZ_INSIDER_DATABASE_DIR;
process.env.BLZ_INSIDER_MODE = '1';
process.env.BLZ_INSIDER_DATABASE_DIR = databaseDir;

const db = require('../niveau/src/database/database') as import('better-sqlite3').Database;
const {
    globalStats, messageChannelCount, messageChannelStats, recordMessageActivity, recordVoiceActivity,
    personalStats, userStats, userStatsCount, voiceChannelCount, voiceChannelStats,
} = require('../niveau/src/services/stats') as typeof import('../niveau/src/services/stats');
const { data: statsCommand, navigationRow } = require('../niveau/src/commands/core/stats') as typeof import('../niveau/src/commands/core/stats');
const { renderLeaderboard } = require('../niveau/src/render/leaderboard') as typeof import('../niveau/src/render/leaderboard');
const { renderPersonalStats } = require('../niveau/src/render/stats-profile') as typeof import('../niveau/src/render/stats-profile');

after(() => {
    db.close();
    rmSync(databaseDir, { recursive: true, force: true });
    if (previousInsiderMode === undefined) delete process.env.BLZ_INSIDER_MODE;
    else process.env.BLZ_INSIDER_MODE = previousInsiderMode;
    if (previousDatabaseDir === undefined) delete process.env.BLZ_INSIDER_DATABASE_DIR;
    else process.env.BLZ_INSIDER_DATABASE_DIR = previousDatabaseDir;
});

test('activity stats aggregate messages and clip voice segments to selected time windows', () => {
    const now = Date.now();
    recordMessageActivity('guild-stats', 'text-general', 'general', 'stats-user-1', now - 30_000);
    recordMessageActivity('guild-stats', 'text-general', 'general', 'stats-user-1', now - 20_000);
    recordMessageActivity('guild-stats', 'text-old', 'old', 'stats-user-2', now - 2 * 60 * 60_000);
    recordVoiceActivity('guild-stats', 'voice-main', 'Vocal principal', 'stats-user-1', now - 120_000, 90_000);
    recordVoiceActivity('guild-stats', 'temp-voice-category', 'Salon vocal temporaire', 'stats-user-2', now - 120_000, 60_000);

    assert.deepEqual(globalStats('guild-stats', null, now), {
        messages: 3,
        voiceMs: 150_000,
        activeUsers: 2,
    });
    assert.deepEqual(globalStats('guild-stats', now - 60_000, now), {
        messages: 2,
        voiceMs: 30_000,
        activeUsers: 1,
    });
    assert.equal(messageChannelCount('guild-stats', null, now), 2);
    assert.equal(messageChannelStats('guild-stats', null, 1, now)[0].channelName, 'general');
    assert.equal(messageChannelStats('guild-stats', null, 1, now, 1)[0].channelName, 'old');
    assert.equal(voiceChannelCount('guild-stats', null, now), 2);
    assert.equal(voiceChannelStats('guild-stats', null, 10, now).find((row) => row.channelId === 'temp-voice-category')?.channelName, 'Salon vocal temporaire');
    assert.equal(userStats('guild-stats', null, 'voice', undefined, 1, now)[0].userId, 'stats-user-1');
    assert.equal(userStatsCount('guild-stats', null, undefined, now), 2);
    assert.equal(userStats('guild-stats', null, 'voice', undefined, 1, now, 1)[0].userId, 'stats-user-2');
    assert.equal(userStats('guild-stats', null, 'messages', 'stats-user-2', 1, now)[0].messages, 1);
    const personal = personalStats('guild-stats', 'stats-user-1', now - 60_000, now, 60_000);
    assert.equal(personal.messages, 2);
    assert.equal(personal.previousMessages, 0);
    assert.equal(personal.voiceMs, 30_000);
    assert.equal(personal.textChannels[0].channelName, 'general');
    assert.equal(personal.voiceChannels[0].channelName, 'Vocal principal');
});

test('pagination buttons keep distinct custom IDs when both are disabled', () => {
    const buttons = navigationRow('owner', 'guild', 'global', '48h', '-', 'messages', 0, 1).toJSON().components;
    const ids = buttons.map((button) => {
        if (!('custom_id' in button)) throw new Error('Expected button custom ID.');
        return button.custom_id;
    });

    assert.equal(buttons.length, 2);
    assert.notEqual(ids[0], ids[1]);
    assert.equal(buttons[0].disabled, true);
    assert.equal(buttons[1].disabled, true);
});

test('statistics leaderboard loads and renders message and voice emoji assets', async () => {
    const image = await renderLeaderboard({
        title: 'Statistiques',
        accent: '#5865f2',
        rows: [{
            name: 'Membre',
            value: '1k · 2 h',
            valueParts: [
                { emojiSlug: '1f4ac', value: '1k' },
                { emojiSlug: '1f399', value: '2 h' },
            ],
            ratio: 1,
        }],
        showProgressBar: false,
    });

    assert.deepEqual(image.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
});

test('personal stats card renders the comparison and top channel panels', async () => {
    const image = await renderPersonalStats({
        displayName: 'Membre',
        avatarUrl: null,
        periodLabel: 'Dernières 48h',
        stats: {
            messages: 14,
            previousMessages: 10,
            voiceMs: 90 * 60_000,
            textChannels: [{ channelId: 'text-1', channelName: 'general', count: 14 }],
            voiceChannels: [{ channelId: 'voice-1', channelName: 'Vocal', count: 90 * 60_000 }],
        },
    });

    assert.deepEqual(image.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
});

test('stats command keeps the personal view under the singular utilisateur subcommand', () => {
    const subcommands = statsCommand.toJSON().options ?? [];
    const names = subcommands.map((option) => option.name);
    const personal = subcommands.find((option) => option.name === 'utilisateur');

    assert.deepEqual(names, ['global', 'salons', 'vocaux', 'utilisateur']);
    assert.ok(personal && 'options' in personal);
    assert.ok(personal.options?.some((option) => option.name === 'utilisateur'));
});
