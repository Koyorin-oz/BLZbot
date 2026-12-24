import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'blz-giveaway-test-'));
process.env.BLZ_GIVEAWAYS_DB_PATH = path.join(temporaryDirectory, 'giveaways.db');

/* eslint-disable @typescript-eslint/no-require-imports */
const { parseGiveawayEndTime } = require('../modération/src/utils/giveaway-time') as {
    parseGiveawayEndTime: (value: string, now?: number) => number;
};
const presentation = require('../modération/src/utils/giveaway-presentation') as {
    buildEntriesMessage: (giveaway: any, entries: any[], page: number, viewerId: string) => any;
    buildGiveawayMessage: (giveaway: any, count: number, options?: any) => any;
    buildLeaveConfirmation: (id: string, seconds: number, readyAt: number) => any;
};
const commandData = require('../modération/src/commands/giveaway').data.toJSON() as any;
const giveawayService = require('../modération/src/modules/giveaways') as {
    findByMessageId: (messageId: string, guildId: string) => any;
    finishGiveaway: (id: string, client: any) => Promise<any>;
    getCount: (id: string) => number;
    getEntryList: (id: string) => any[];
    getGiveawayById: (id: string) => any;
    handleComponent: (interaction: any, client: any) => Promise<unknown>;
    recordGiveaway: (giveaway: any) => any;
    close: () => void;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const now = Date.parse('2026-12-24T12:00:00.000Z');

test('giveaway duration parser supports compact, French, English, and Paris-local dates', () => {
    assert.equal(parseGiveawayEndTime('1w', now), now + 7 * 24 * 60 * 60 * 1000);
    assert.equal(parseGiveawayEndTime('1 semaine', now), now + 7 * 24 * 60 * 60 * 1000);
    assert.equal(parseGiveawayEndTime('2h30', now), now + 150 * 60 * 1000);
    assert.equal(
        parseGiveawayEndTime('14 janvier 2027 à 17h00', now),
        Date.parse('2027-01-14T16:00:00.000Z'),
    );
    assert.equal(
        parseGiveawayEndTime('tomorrow at 5pm', now),
        Date.parse('2026-12-25T16:00:00.000Z'),
    );
    assert.throws(() => parseGiveawayEndTime('pas une date', now), /Date non comprise/);
    assert.throws(() => parseGiveawayEndTime('2026-12-23T12:00:00Z', now), /dans le futur/);
});

test('/giveaway exposes start and end with the requested limits', () => {
    const start = commandData.options.find((option: any) => option.name === 'start');
    const end = commandData.options.find((option: any) => option.name === 'end');
    const options = Object.fromEntries(start.options.map((option: any) => [option.name, option]));
    assert.deepEqual(commandData.options.map((option: any) => option.name), ['start', 'end']);
    assert.equal(options.duree.required, true);
    assert.equal(options.gagnants.min_value, 1);
    assert.equal(options.gagnants.max_value, 25);
    assert.equal(options.recompense.max_length, 100);
    assert.deepEqual(options.type.choices.map((choice: any) => choice.value), ['server', 'person']);
    assert.equal(options.image.required, false);
    assert.equal(options.role_requis.required, false);
    assert.equal(options.hosted.required, false);
    assert.equal(end.options[0].name, 'message');
});

test('giveaway entry lists pin the viewer and main messages disable actions after the draw', () => {
    const giveaway = {
        id: 'giveaway-test',
        reward: 'Une récompense',
        ends_at: now + 60_000,
        host_type: 'server',
        host_id: null,
        winner_count: 2,
        role_id: null,
    };
    const entries = Array.from({ length: 30 }, (_, index) => ({
        user_id: `user-${index}`,
        joined_at: now + index,
    }));
    const list = presentation.buildEntriesMessage(giveaway, entries, 0, 'user-29')
        .components[0].toJSON();
    assert.equal(list.components.at(-1).content.startsWith('#30 - <@user-29>'), true);
    assert.equal(list.components[2].content.split('\n').length, 25);

    const ended = presentation.buildGiveawayMessage(giveaway, 30, {
        ended: true,
        resultUrl: 'https://discord.com/channels/1/2/3',
    }).components[0].toJSON();
    assert.deepEqual(
        ended.components[3].components.map((button: any) => button.disabled),
        [true, true],
    );
    assert.match(ended.components.at(-1).content, /\[Voir le résultat\]/);

    const confirmation = presentation.buildLeaveConfirmation('giveaway-test', 0, Date.now() + 4_000)
        .components[0].toJSON();
    assert.equal(confirmation.components[0].content, '## Êtes-vous sûrs de ne plus vouloir participer ?');
    assert.deepEqual(
        confirmation.components[1].components.map((button: any) => button.label),
        ['Oui', 'Annuler'],
    );
    assert.equal(confirmation.components[1].components.every((button: any) => button.disabled !== true), true);
});

test('ending a giveaway draws unique winners, announces them, and links its final container', async () => {
    const giveaway = {
        id: 'giveaway-integration',
        guild_id: 'guild-test',
        channel_id: 'channel-test',
        message_id: 'giveaway-message',
        host_type: 'person',
        host_id: 'host-test',
        reward: 'Une récompense test',
        ends_at: Date.now() + 60_000,
        winner_count: 2,
        role_id: null,
        image_name: null,
    };
    giveawayService.recordGiveaway(giveaway);
    let finalPayload: any;
    let announcementPayload: any;
    let resultMessage: any;
    const sourceMessage = {
        edit: async (payload: any) => {
            finalPayload = payload;
            return sourceMessage;
        },
    };
    const channel = {
        guildId: giveaway.guild_id,
        isTextBased: () => true,
        messages: {
            fetch: async (id: string) => {
                if (id === giveaway.message_id) return sourceMessage;
                if (resultMessage?.id === id) return resultMessage;
                const error: any = new Error('Unknown Message');
                error.code = 10008;
                throw error;
            },
        },
        send: async (payload: any) => {
            announcementPayload = payload;
            resultMessage = {
                id: 'result-message',
                url: 'https://discord.com/channels/guild-test/channel-test/result-message',
            };
            return resultMessage;
        },
    };
    const client = { channels: { fetch: async () => channel } };

    for (let index = 0; index < 4; index++) {
        await giveawayService.handleComponent({
            customId: `giveaway_join:${giveaway.id}`,
            guildId: giveaway.guild_id,
            guild: { members: { fetch: async () => ({ roles: { cache: { has: () => true } } }) } },
            user: { id: `entrant-${index}`, bot: false },
            reply: async () => undefined,
        }, client);
    }
    assert.equal(giveawayService.getCount(giveaway.id), 4);

    const ended = await giveawayService.finishGiveaway(giveaway.id, client);
    const winners = JSON.parse(ended.winner_ids);
    assert.equal(ended.status, 'ended');
    assert.equal(winners.length, 2);
    assert.equal(new Set(winners).size, 2);
    assert.ok(winners.every((winner: string) => giveawayService.getEntryList(giveaway.id)
        .some((entry: any) => entry.user_id === winner)));
    assert.match(announcementPayload.content, /Giveaway terminé/);
    assert.ok(announcementPayload.allowedMentions.users.every((id: string) => winners.includes(id)));
    assert.equal(finalPayload.components[0].toJSON().components.at(-1).content,
        '-# **[Voir le résultat](https://discord.com/channels/guild-test/channel-test/result-message)**');
    assert.equal(
        giveawayService.findByMessageId(giveaway.message_id, giveaway.guild_id).status,
        'ended',
    );
});

test.after(() => {
    giveawayService.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});
