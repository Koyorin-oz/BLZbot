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
    userStats, userStatsCount, voiceChannelCount, voiceChannelStats,
} = require('../niveau/src/services/stats') as typeof import('../niveau/src/services/stats');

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
});
