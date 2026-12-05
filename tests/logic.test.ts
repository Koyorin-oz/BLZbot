// DESTINATION: tests/logic.test.ts   —   lancer avec : npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// Base SQLite jetable : on réutilise le mécanisme du mode Insider pour ne jamais toucher à la vraie base.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blz-test-'));
process.env.BLZ_INSIDER_MODE = '1';
process.env.BLZ_INSIDER_DATABASE_DIR = tmp;
process.env.NOEL_START = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()); // jour 1 = aujourd'hui

/* eslint-disable @typescript-eslint/no-require-imports */
const ranks = require('../niveau/src/config/ranks') as typeof import('../niveau/src/config/ranks');
const rankRoles = require('../niveau/src/services/roles') as typeof import('../niveau/src/services/roles');
const settings = require('../niveau/src/services/settings') as typeof import('../niveau/src/services/settings');
const prog = require('../niveau/src/services/progression') as typeof import('../niveau/src/services/progression');
const users = require('../niveau/src/services/users') as typeof import('../niveau/src/services/users');
const groups = require('../niveau/src/services/groups') as typeof import('../niveau/src/services/groups');
const quests = require('../niveau/src/services/quests/service') as typeof import('../niveau/src/services/quests/service');
const qdefs = require('../niveau/src/services/quests/definitions') as typeof import('../niveau/src/services/quests/definitions');
const streak = require('../niveau/src/services/streak') as typeof import('../niveau/src/services/streak');
const eco = require('../niveau/src/services/economy') as typeof import('../niveau/src/services/economy');
const noelCfg = require('../niveau/src/services/noel/config') as typeof import('../niveau/src/services/noel/config');
const noel = require('../niveau/src/services/noel/service') as typeof import('../niveau/src/services/noel/service');
const cardCatalog = require('../niveau/src/services/cards/catalog') as typeof import('../niveau/src/services/cards/catalog');
const cards = require('../niveau/src/services/cards/service') as typeof import('../niveau/src/services/cards/service');
const activity = require('../niveau/src/services/activity') as typeof import('../niveau/src/services/activity');
const mini = require('../niveau/src/services/minigames') as typeof import('../niveau/src/services/minigames');
const errorReports = require('../niveau/src/services/error-reports') as typeof import('../niveau/src/services/error-reports');
const db = require('../niveau/src/database/database') as import('better-sqlite3').Database;

const noQuestRewards = (id: string) => db.prepare('DELETE FROM quest_state WHERE user_id = ?').run(id);

test('rangs : table d\'XP', () => {
    assert.equal(ranks.totalXpToReach(500), 3_022_275); // (la doc annonçait 3 052 125 : erreur de calcul)
    assert.deepEqual([1, 2, 5, 6, 10, 11, 16, 51, 61, 401, 451, 501].map(ranks.xpCostOfLevel), [10, 20, 50, 75, 75, 100, 150, 500, 750, 12000, 15000, 30000]);
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(0)].name, 'Sans rang');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(4)].name, 'Sans rang');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(5)].name, 'Bronze');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(10)].name, 'Bronze');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(11)].name, 'Argent');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(501)].name, 'STAR');
});

test('progression : Bronze est attribué automatiquement au niveau 5', () => {
    users.getUser('bronze-auto', 'bronze-auto');
    const beforeBronze = prog.grantXp('bronze-auto', 100, 'activity');
    let user = users.getUser('bronze-auto');
    assert.equal(beforeBronze.gained, 4);
    assert.equal(user.level, 4);
    assert.equal(user.rank_index, 0);
    assert.equal(prog.isBlocked(user), false);

    const atBronze = prog.grantXp('bronze-auto', 50, 'activity');
    user = users.getUser('bronze-auto');
    assert.equal(atBronze.gained, 1);
    assert.equal(user.level, 5);
    assert.equal(user.rank_index, 1);
});

test('progression : blocage au palier, XP de récompense mise de côté, promotion payante', () => {
    users.getUser('p1', 'p1');
    prog.grantXp('p1', 1_000_000, 'activity');
    noQuestRewards('p1');
    let u = users.getUser('p1');
    assert.equal(u.level, 10);
    assert.ok(prog.isBlocked(u));
    assert.equal(prog.grantXp('p1', 500, 'activity').dropped, 500);       // activité perdue
    assert.equal(prog.grantXp('p1', 500, 'reward').stored, 500);          // récompense mise de côté
    users.setColumns('p1', { starss: 0 });
    assert.equal(prog.promote('p1', quests.getQuestStats('p1')).ok, false); // pas assez de starss
    users.setColumns('p1', { starss: 10_000 });
    const res = prog.promote('p1', quests.getQuestStats('p1'));
    assert.equal(res.ok, true);
    u = users.getUser('p1');
    assert.equal(u.rank_index, 2);
    assert.equal(u.pending_xp, 0);
    assert.ok(u.level >= 11);
    assert.equal(res.ok && res.starssPaid, 10_000);
});

test('progression : conditions supplémentaires (messages) pour passer Platine', () => {
    users.getUser('p2', 'p2');
    users.setColumns('p2', { rank_index: 3, level: 30, xp: 250, starss: 60_000, messages: 10 });
    const bad = prog.promote('p2', quests.getQuestStats('p2'));
    assert.equal(bad.ok, false);
    users.setColumns('p2', { messages: 300 });
    const promoted = prog.promote('p2', quests.getQuestStats('p2'));
    assert.equal(promoted.ok, true);
    assert.equal(users.getUser('p2').rank_index, 4);
});

test('rôles de rang : les IDs configurés restent exclusifs, sans créer de rôle', async () => {
    const ranksWithRoles = ranks.RANKS.filter((rank) => rank.roleId);
    const roleIds = ranksWithRoles.map((rank) => rank.roleId!);
    assert.equal(new Set(roleIds).size, roleIds.length);
    assert.ok(roleIds.every((id) => /^\d{17,22}$/.test(id)));

    const { Collection } = require('discord.js') as typeof import('discord.js');
    const configuredRoles = new Collection<string, { id: string; name: string }>();
    for (const rank of ranksWithRoles) configuredRoles.set(rank.roleId!, { id: rank.roleId!, name: rank.name });
    const memberRoles = new Collection<string, { id: string; name: string }>();
    const bronzeRole = configuredRoles.get(ranks.RANKS[1].roleId!)!;
    const starRole = configuredRoles.get(ranks.RANKS[ranks.RANKS.length - 1].roleId!)!;
    memberRoles.set(bronzeRole.id, bronzeRole);
    memberRoles.set(starRole.id, starRole);
    const members = new Collection<string, { id: string }>();
    const guild = {
        id: 'rank-role-guild',
        name: 'Test',
        roles: {
            cache: configuredRoles,
            fetch: async (id: string) => configuredRoles.get(id) ?? null,
        },
        members: {
            cache: members,
            fetch: async (id?: string) => {
                if (id === undefined) return members;
                const found = members.get(id);
                if (!found) throw new Error('Membre absent');
                return found;
            },
        },
    };
    const member = {
        id: 'rank-role-test',
        guild,
        roles: {
            cache: memberRoles,
            add: async (role: { id: string; name: string }) => { memberRoles.set(role.id, role); },
            remove: async (rolesToRemove: typeof memberRoles) => { for (const role of rolesToRemove.values()) memberRoles.delete(role.id); },
        },
    };
    members.set(member.id, member);
    users.getUser(member.id);
    const legendary = ranks.RANKS.findIndex((rank) => rank.key === 'legendaire');
    users.setColumns(member.id, { rank_index: legendary, level: 260 });
    const rankRoles = require('../niveau/src/services/roles') as typeof import('../niveau/src/services/roles');
    await rankRoles.syncRankRole(member as never, legendary);
    assert.deepEqual([...memberRoles.keys()], [ranks.RANKS[legendary].roleId]);

    await rankRoles.syncRankRole(member as never, 0);
    assert.equal(memberRoles.size, 0, 'aucun rôle de rang avant Bronze');

    memberRoles.set(bronzeRole.id, bronzeRole);
    memberRoles.set(starRole.id, starRole);
    const guilds = new Collection<string, typeof guild>();
    guilds.set(guild.id, guild);
    const client = { guilds: { cache: guilds } };
    const previousGuildIds = { GUILD_ID: process.env.GUILD_ID, BLZ_MAIN_GUILD_ID: process.env.BLZ_MAIN_GUILD_ID };
    process.env.GUILD_ID = '';
    process.env.BLZ_MAIN_GUILD_ID = '';
    try {
        await rankRoles.syncRankRolesOnStartup(client as never);
    } finally {
        for (const [key, value] of Object.entries(previousGuildIds)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
    assert.deepEqual([...memberRoles.keys()], [ranks.RANKS[legendary].roleId], 'au démarrage, seul le rôle du rang enregistré reste attribué');
});

test('paramètres : le rôle de rang est affiché par défaut, caché et resynchronisé', async () => {
    const userId = 'rank-role-preference';
    users.getUser(userId, userId);
    assert.equal(settings.getSetting(userId, 'show_rank_role'), true);

    const { Collection } = require('discord.js') as typeof import('discord.js');
    const guildRoles = new Collection<string, { id: string; name: string }>();
    for (const rank of ranks.RANKS) {
        if (rank.roleId) guildRoles.set(rank.roleId, { id: rank.roleId, name: rank.name });
    }
    const memberRoles = new Collection<string, { id: string; name: string }>();
    const bronze = ranks.RANKS.find((rank) => rank.key === 'bronze')!;
    const platinum = ranks.RANKS.findIndex((rank) => rank.key === 'platine');
    users.setColumns(userId, { rank_index: platinum });
    memberRoles.set(bronze.roleId!, guildRoles.get(bronze.roleId!)!);
    let member: { id: string; guild: unknown; roles: unknown };
    const guild = {
        id: 'rank-role-preference-guild',
        name: 'Test',
        roles: { cache: guildRoles, fetch: async (id: string) => guildRoles.get(id) },
        members: { fetch: async () => member },
    };
    member = {
        id: userId,
        guild,
        roles: {
            cache: memberRoles,
            add: async (role: { id: string; name: string }) => { memberRoles.set(role.id, role); },
            remove: async (removed: typeof memberRoles) => { for (const role of removed.values()) memberRoles.delete(role.id); },
        },
    };
    const rankIds = new Set(ranks.RANKS.flatMap((rank) => rank.roleId ? [rank.roleId] : []));

    await rankRoles.syncRankRole(member as never, platinum);
    assert.equal(memberRoles.has(ranks.RANKS[platinum].roleId!), true);
    assert.equal(memberRoles.has(bronze.roleId!), false);

    settings.toggleSetting(userId, 'show_rank_role');
    await rankRoles.syncRankRole(member as never, platinum);
    assert.equal([...memberRoles.keys()].some((id) => rankIds.has(id)), false);

    settings.toggleSetting(userId, 'show_rank_role');
    memberRoles.set(bronze.roleId!, guildRoles.get(bronze.roleId!)!);
    const guilds = new Collection<string, typeof guild>();
    guilds.set(guild.id, guild);
    const previousGuildIds = { GUILD_ID: process.env.GUILD_ID, BLZ_MAIN_GUILD_ID: process.env.BLZ_MAIN_GUILD_ID };
    process.env.GUILD_ID = '';
    process.env.BLZ_MAIN_GUILD_ID = '';
    try {
        await rankRoles.syncUserRankRoles({ guilds: { cache: guilds } } as never, userId);
    } finally {
        for (const [key, value] of Object.entries(previousGuildIds)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
    assert.equal(memberRoles.has(ranks.RANKS[platinum].roleId!), true);
    assert.equal(memberRoles.has(bronze.roleId!), false);

    memberRoles.set(bronze.roleId!, guildRoles.get(bronze.roleId!)!);
    guildRoles.delete(ranks.RANKS[platinum].roleId!);
    await rankRoles.syncRankRole(member as never, platinum);
    assert.equal(memberRoles.has(bronze.roleId!), false);
});

test('groupes : niveaux de TP, bonus, taille max', () => {
    assert.equal(groups.groupLevelFromTp(31_500).level, 20);
    assert.equal(groups.groupLevelFromTp(806_499).level, 49);
    assert.equal(groups.groupLevelFromTp(806_500).level, 50);
    ['g1', 'g2', 'g3', 'g4', 'g5'].forEach((id) => users.getUser(id, id));
    const created = groups.createGroup('g1', 'Les Elfes');
    assert.ok(created.ok);
    const gid = (created as { value: number }).value;
    for (const id of ['g2', 'g3', 'g4']) assert.ok(groups.addMember(gid, id).ok);
    assert.equal(groups.addMember(gid, 'g5').ok, false);
    groups.addTp('g1', 31_500);
    assert.ok(Math.abs(groups.groupBonusOf('g2') - 0.2) < 1e-9);
    assert.ok(Math.abs(prog.getMultipliers('g2').xp - 1.2) < 1e-9);
});

test('quêtes : 44 quêtes, 1 par rareté, relance payante', () => {
    assert.equal(qdefs.QUESTS.length, 44);
    users.getUser('q1', 'q1');
    assert.equal(Object.keys(quests.getActiveQuests('q1')).length, 6);
    users.setColumns('q1', { starss: 100_000 });
    assert.ok(quests.rerollQuest('q1', 'commune').ok);
    assert.equal(users.getUser('q1').starss, 50_000);
});

test('quêtes : une quête de niveau déjà atteint n’est pas attribuée ni relancée', () => {
    const userId = 'q-level';
    users.getUser(userId, userId);
    users.setColumns(userId, { level: 4 });
    noQuestRewards(userId);
    for (const def of qdefs.QUESTS.filter((q) => q.rarity === 'commune' && q.key !== 'c_lvl5')) {
        db.prepare('INSERT INTO quest_done (user_id, quest_key, rarity, done_at) VALUES (?, ?, ?, ?)').run(userId, def.key, def.rarity, Date.now());
    }

    assert.equal(quests.getActiveQuests(userId).commune?.def.key, 'c_lvl5');
    users.setColumns(userId, { level: 5 });
    assert.equal(quests.getActiveQuests(userId).commune, undefined);
    assert.equal(quests.rerollQuest(userId, 'commune').ok, false);

    const newUserId = 'q-level-new';
    users.getUser(newUserId, newUserId);
    users.setColumns(newUserId, { level: 5, starss: 100_000 });
    noQuestRewards(newUserId);
    assert.notEqual(quests.getActiveQuests(newUserId).commune?.def.key, 'c_lvl5');
    const rerolled = quests.rerollQuest(newUserId, 'commune');
    assert.ok(rerolled.ok);
    assert.notEqual(rerolled.def.key, 'c_lvl5');
});

test('streak : 10 messages pour valider, paliers de récompense', () => {
    assert.equal(streak.recordStreakActivity('s1', { messages: 9 }).validated, false);
    const v = streak.recordStreakActivity('s1', { messages: 1 });
    assert.equal(v.validated, true);
    assert.equal(v.streak, 1);
    assert.equal(streak.recordStreakActivity('s1', { messages: 50 }).validated, false); // une seule validation par jour
    assert.deepEqual([10, 11, 20, 21, 100].map(streak.streakReward), [0, 1000, 1000, 2000, 50000]);
});

test('économie : boutique (cooldown 3 h) et /payer (cooldown 6 h)', () => {
    users.getUser('e1', 'e1'); users.getUser('e2', 'e2');
    eco.grantStarss('e1', 200_000);
    assert.equal(eco.buyBoost('e1', 'xp').ok, true);
    const again = eco.buyBoost('e1', 'xp');
    assert.equal(again.ok === false && again.reason, 'cooldown');
    assert.equal(eco.payUser('e1', 'e2', 1000).ok, true);
    const pay2 = eco.payUser('e1', 'e2', 1000);
    assert.equal(pay2.ok === false && pay2.reason, 'cooldown');
});

test('Noël : verdicts des quêtes communes, étoiles rouges, butin', () => {
    const q = noelCfg.COMMON_QUESTS;
    assert.equal(q.length, 24);
    assert.equal(noel.evaluateDay(q[13], 4, false), null);       // jour 14 : < 5 messages vocaux
    assert.equal(noel.evaluateDay(q[13], 5, false), 'failed');
    assert.equal(noel.evaluateDay(q[13], 4, true), 'success');
    assert.equal(noel.evaluateDay(q[15], 29, true), 'failed');   // jour 16 : 30 % de réactions
    assert.equal(noel.evaluateDay(q[15], 30, true), 'success');
    assert.equal(noelCfg.finalRedStars(100, 20), 83);            // exemple de la doc
    assert.equal(noelCfg.LOOT_TABLE.reduce((s, e) => s + e.weight, 0), 100);
    const counts = new Map<string, number>();
    const N = 100_000;
    for (let i = 0; i < N; i++) { const l = noelCfg.rollLoot(); const k = l.kind === 'role' ? `role-${l.which}` : `${l.kind}-${l.n}`; counts.set(k, (counts.get(k) ?? 0) + 1); }
    assert.ok(Math.abs((counts.get('starss-2000') ?? 0) / N - 0.5) < 0.01);
    assert.ok(Math.abs((counts.get('role-king') ?? 0) / N - 0.003) < 0.002);
});

test('Noël : calendrier (1 ouverture / jour) et quête individuelle', () => {
    users.getUser('n1', 'n1');
    assert.equal(noel.currentDay(), 1);
    const slots = noel.getSlots('n1');
    assert.equal(new Set(slots.map((s) => s.key)).size, 3);
    const opened = noel.openCalendar('n1');
    assert.ok(opened.ok);
    assert.equal(noel.getRedStars('n1'), 1);
    const again = noel.openCalendar('n1');
    assert.equal(again.ok === false && again.reason, 'already');
    // On fixe les 3 cases pour éviter tout aléa : une seule quête « 50 messages ».
    db.prepare("UPDATE noel_slots SET quest_key = 'msg50' WHERE user_id = 'n1' AND slot = 0").run();
    db.prepare("UPDATE noel_slots SET quest_key = 'levelup' WHERE user_id = 'n1' AND slot = 1").run();
    db.prepare("UPDATE noel_slots SET quest_key = 'minigame' WHERE user_id = 'n1' AND slot = 2").run();
    for (let i = 0; i < 50; i++) noel.onMessage({ userId: 'n1', isGeneral: false, isVoiceMessage: false, voiceSeconds: 0, isGif: false, images: 0, inMedias: false });
    assert.equal(noel.getRedStars('n1'), 2);
    assert.ok(noel.getAchievements('n1').includes('msg50'));
});

test('Cartes : progression, rôles dynamiques, réponses staff et succès Noël', () => {
    const userId = 'cards-test';
    users.getUser(userId, userId);
    users.setColumns(userId, { messages: 100, rank_index: 1, level: 5, starss: 10_000 });
    cards.trackCardMedia(userId, 10, 1);
    for (let i = 0; i < 60; i++) cards.trackEligibleVoiceMinute(userId);
    for (let i = 0; i < 9; i++) cards.trackCardReaction(userId, `reaction-message-${i}`);
    cards.trackCardReaction(userId, 'reaction-message-0');
    let collection = cards.getCardCollection(userId);
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'reactions:10')?.owned, 'plusieurs réactions sur un même message ne comptent qu’une fois');
    cards.trackCardReaction(userId, 'reaction-message-9');
    for (let i = 10; i < 1_000; i++) cards.trackCardReaction(userId, `reaction-message-${i}`);

    for (const quest of qdefs.QUESTS_BY_RARITY('commune')) {
        db.prepare('INSERT OR IGNORE INTO quest_done (user_id, quest_key, rarity, done_at) VALUES (?, ?, ?, ?)').run(userId, quest.key, quest.rarity, Date.now());
    }
    db.prepare('INSERT OR IGNORE INTO noel_achievements (user_id, quest_key, at) VALUES (?, ?, ?)').run(userId, 'msg50', Date.now());

    const boosterRoleId = '1170361439345704962';
    const developerRoleId = '1335390733003259964';
    const blzRoleId = '1433460236470980608';
    const koyoRoleId = '1433460248789778524';
    const blzUserId = '845654783264030721';
    const koyoUserId = '1278372257483456603';
    collection = cards.getCardCollection(userId, new Set([boosterRoleId, blzRoleId, koyoRoleId]));
    const owned = new Set(collection.cards.filter((entry) => entry.owned).map((entry) => entry.definition.key));
    for (const key of ['messages:100', 'voiceMinutes:60', 'images:10', 'gifs:1', 'reactions:10', 'reactions:50', 'reactions:100', 'reactions:500', 'reactions:1000', 'starss:10000', 'rank:bronze', 'quest:commune', 'role:booster', 'noel:msg50']) {
        assert.ok(owned.has(key), `la carte ${key} doit être débloquée`);
    }
    assert.ok(!owned.has('reply:developpeur'));
    assert.ok(!owned.has('role:blzstarss'));
    assert.ok(!owned.has('role:koyorin'));

    cards.recordStaffReply(userId, 'developer-user', new Set([developerRoleId]));
    collection = cards.getCardCollection(userId, new Set([boosterRoleId]));
    assert.ok(collection.cards.find((entry) => entry.definition.key === 'reply:developpeur')?.owned);

    cards.recordStaffReply(userId, blzUserId, new Set());
    collection = cards.getCardCollection(userId, new Set([blzRoleId, koyoRoleId]));
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'role:blzstarss')?.owned);
    assert.ok(collection.cards.find((entry) => entry.definition.key === 'reply-user:blzstarss')?.owned);
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'role:koyorin')?.owned);

    cards.recordStaffReply(userId, koyoUserId, new Set());
    collection = cards.getCardCollection(userId);
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'role:koyorin')?.owned);
    assert.ok(collection.cards.find((entry) => entry.definition.key === 'reply-user:koyorin')?.owned);

    const blzAccountCards = cards.getCardCollection(blzUserId).cards;
    assert.ok(blzAccountCards.find((entry) => entry.definition.key === 'role:blzstarss')?.owned);
    assert.ok(!blzAccountCards.find((entry) => entry.definition.key === 'role:koyorin')?.owned);
    const koyoAccountCards = cards.getCardCollection(koyoUserId).cards;
    assert.ok(koyoAccountCards.find((entry) => entry.definition.key === 'role:koyorin')?.owned);
    assert.ok(!koyoAccountCards.find((entry) => entry.definition.key === 'role:blzstarss')?.owned);

    users.setColumns(userId, {
        starss: 9_999,
        shown_achievements: JSON.stringify(['role:booster', 'messages:100', 'starss:10000']),
    });
    collection = cards.getCardCollection(userId);
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'role:booster')?.owned);
    assert.ok(!collection.cards.find((entry) => entry.definition.key === 'starss:10000')?.owned);
    assert.deepEqual(collection.selected, ['messages:100']);
    assert.ok(owned.has('quest-task:c_salut'));
    assert.equal(cardCatalog.CARD_CATALOG.length, 125);
    assert.equal(new Set(cardCatalog.CARD_CATALOG.map((entry) => entry.key)).size, 125);
});

test('Cartes : images et GIF détectés sur les pièces jointes, liens directs et aperçus', () => {
    const message = {
        content: 'https://unknown.example/animation.gif',
        attachments: {
            values: () => [
                { contentType: 'image/png', name: 'image.png', url: 'https://cdn.example/image.png' },
                { contentType: 'image/gif', name: 'reaction.gif', url: 'https://cdn.example/reaction.gif' },
            ],
        },
        embeds: [
            { data: { type: 'gifv' }, url: 'https://tenor.com/view/reaction', video: { url: 'https://cdn.example/preview.mp4' }, image: null, thumbnail: null },
            { data: { type: 'rich' }, url: 'https://example.com/image.jpg', video: null, image: { url: 'https://cdn.example/image.jpg' }, thumbnail: null },
        ],
    } as never;
    assert.deepEqual(activity.countCardMedia(message), { images: 2, gifs: 3 });
});

test('Interactions : une indisponibilité HTTP 5xx est rapportée sans nouvelle requête de réponse', async () => {
    const registry = require('../niveau/src/loader/registry') as typeof import('../niveau/src/loader/registry');
    const interactions = require('../niveau/src/events/interactionCreate') as typeof import('../niveau/src/events/interactionCreate');
    const componentId = 'test-outage:button';
    const outage = Object.assign(new Error('Service Unavailable'), { name: 'HTTPError', status: 503 });
    const handler = async (): Promise<void> => { throw outage; };
    const entry = { prefix: 'test-outage:', handler: handler as never };
    let replyCount = 0;
    registry.componentHandlers.push(entry);
    try {
        await interactions.execute({
            isAutocomplete: () => false,
            isChatInputCommand: () => false,
            isMessageComponent: () => true,
            isModalSubmit: () => false,
            isRepliable: () => true,
            customId: componentId,
            user: { id: 'outage-user', username: 'test' },
            channel: null,
            channelId: null,
            guild: null,
            guildId: null,
            replied: false,
            deferred: false,
            reply: async () => { replyCount++; },
            followUp: async () => { replyCount++; },
        } as never);
    } finally {
        registry.componentHandlers.splice(registry.componentHandlers.indexOf(entry), 1);
    }

    assert.equal(replyCount, 0);
    const report = errorReports.listErrorReports(100, 0).reports
        .find((item) => item.user_id === 'outage-user' && item.command_name === `Composant ${componentId}`);
    assert.equal(report?.message, 'Service Unavailable');
});

test('Profil : réessaie une fois l’acquittement après un HTTP 503', async () => {
    const prof = require('../niveau/src/commands/core/profil') as typeof import('../niveau/src/commands/core/profil');
    let attempts = 0;
    const response = await prof.retryDiscordAcknowledgement(async () => {
        attempts++;
        if (attempts === 1) throw Object.assign(new Error('Service Unavailable'), { name: 'HTTPError', status: 503 });
        return 'acknowledged';
    });
    assert.equal(response, 'acknowledged');
    assert.equal(attempts, 2);

    attempts = 0;
    await assert.rejects(() => prof.retryDiscordAcknowledgement(async () => {
        attempts++;
        throw Object.assign(new Error('Service Unavailable'), { name: 'HTTPError', status: 503 });
    }));
    assert.equal(attempts, 2, 'une indisponibilité persistante ne déclenche pas de boucle de réessai');
});

test('Erreurs : rapports persistants, identifiants courts et pagination complète', () => {
    const stack = `Error: panne de test\n    at run (C:\\BLZ\\niveau\\src\\test.ts:12:3)\n${Array.from({ length: 100 }, (_, index) => `    at frame${index} (C:\\BLZ\\niveau\\src\\frame${index}.ts:20:4)`).join('\n')}`;
    const error = new Error('panne de test');
    error.stack = stack;
    const report = errorReports.recordErrorReport(error, {
        userId: '12345678901234567',
        username: 'testeur',
        guildId: '76543210987654321',
        guildName: 'Serveur de test',
        channelId: '11111111111111111',
        channelName: 'journal',
        commandName: '/test',
        source: 'interaction',
    });
    assert.match(report.id, /^err-[a-z0-9]+$/);
    assert.equal(errorReports.getErrorReport(report.id)?.stack, stack);
    assert.equal(errorReports.getErrorReport(report.id.slice(4))?.user_id, '12345678901234567');

    const errorViews = require('../niveau/src/commands/admin/error') as typeof import('../niveau/src/commands/admin/error');
    const list = JSON.stringify(errorViews.errorListContainer('admin', 0).toJSON());
    assert.ok(list.includes(report.id));
    assert.ok(list.includes('@testeur'));

    const detail = errorViews.errorDetailContainer(report, 'admin', 0, 0).toJSON();
    const detailJson = JSON.stringify(detail);
    assert.ok(detailJson.includes('Niveau: ERROR'));
    assert.ok(detailJson.includes('Salon: journal'));
    assert.ok(detailJson.includes('C:\\\\BLZ\\\\niveau\\\\src\\\\test.ts'));
    assert.ok(detailJson.includes('Retour'));
    assert.ok(detailJson.includes(`${report.id}:1`), 'la trace complète est découpée en pages navigables');

    for (let index = 0; index < 10; index++) errorReports.recordErrorReport(new Error(`erreur ${index}`));
    const firstListPage = errorViews.errorListContainer('admin', 0).toJSON() as { components: RawComponent[] };
    assert.ok(inspect(firstListPage.components).count <= 40, 'une page complète de rapports reste sous la limite Discord de composants');
    const secondListPage = JSON.stringify(errorViews.errorListContainer('admin', 1).toJSON());
    assert.ok(secondListPage.includes('Page **2/2**'), 'la liste des rapports est paginée');

    const errorCommand = require('../niveau/src/commands/admin/error') as typeof import('../niveau/src/commands/admin/error');
    assert.equal(errorCommand.data.name, 'error');
    assert.equal(errorCommand.data.toJSON().name_localizations?.fr, 'erreur');
    assert.equal(errorCommand.data.toJSON().default_member_permissions, '8');
    assert.equal(typeof errorCommand.execute, 'function');
    assert.equal(typeof errorCommand.autocomplete, 'function');
    assert.equal(typeof errorCommand.handleComponent, 'function');
});

test('mini-jeux : morpion et puissance 4', () => {
    const b = mini.newTicTacToe(); [0, 4, 8].forEach((i) => { b[i] = 1; });
    assert.equal(mini.tttWinner(b), 1);
    const c = mini.newConnect4(); for (let i = 0; i < 4; i++) mini.c4Drop(c, i, 1);
    assert.equal(mini.c4Winner(c), 1);
    const full = mini.newConnect4(); for (let i = 0; i < 6; i++) mini.c4Drop(full, 6, 2);
    assert.equal(mini.c4Drop(full, 6, 1), -1);
});

// ───────────── Containers (Components V2) ─────────────
interface RawComponent { type: number; content?: string; components?: RawComponent[]; accessory?: RawComponent; items?: unknown[] }

function inspect(json: RawComponent[]): { count: number; text: number } {
    let count = 0;
    let text = 0;
    const walk = (c: RawComponent): void => {
        count += 1;
        if (typeof c.content === 'string') text += c.content.length;
        c.components?.forEach(walk);
        if (c.accessory) walk(c.accessory);
    };
    json.forEach(walk);
    return { count, text };
}

function assertV2(payload: { components: Array<{ toJSON(): unknown }>; flags: number }, label: string): void {
    assert.ok((payload.flags & 32768) === 32768, `${label} : flag IsComponentsV2 manquant`);
    assert.equal(Object.keys(payload).includes('content'), false, `${label} : content interdit en V2`);
    assert.equal(Object.keys(payload).includes('embeds'), false, `${label} : embeds interdit en V2`);
    const json = payload.components.map((c) => c.toJSON() as RawComponent);
    const { count, text } = inspect(json);
    assert.ok(count <= 40, `${label} : ${count} composants (max 40)`);
    assert.ok(text <= 4000, `${label} : ${text} caractères de texte (max 4000)`);
}

test('Containers : profil, quêtes, succès, rang, boutique, groupe, Noël, Temp Voice', async () => {
    const ui = require('../niveau/src/ui/containers') as typeof import('../niveau/src/ui/containers');
    const prof = require('../niveau/src/commands/core/profil') as typeof import('../niveau/src/commands/core/profil');
    const cardsR = require('../niveau/src/render/cards') as typeof import('../niveau/src/render/cards');
    const panel = require('../niveau/src/services/tempvoice/panel') as typeof import('../niveau/src/services/tempvoice/panel');
    users.getUser('v1', 'v1');
    users.setColumns('v1', { rank_index: 3, level: 30, xp: 250 });
    const q = await prof.questsView('v1', 'Test', true);
    assertV2(ui.v2(q.container, { files: q.files }), 'quêtes');
    assert.ok(JSON.stringify(q.container.toJSON()).includes('Rafraîchir'), 'bouton de rafraîchissement des quêtes');
    const profile = await prof.profileView({
        users: {
            cache: new Map(),
            fetch: async () => ({ globalName: 'Test', username: 'Test', displayAvatarURL: () => '' }),
        },
    } as never, null, 'v1', 'v1');
    assertV2(ui.v2(profile.container, { files: profile.files }), 'profil');
    assert.ok(JSON.stringify(profile.container.toJSON()).includes('Rafraîchir'), 'bouton de rafraîchissement du profil');
    const noelCommand = require('../niveau/src/commands/noel/noel') as typeof import('../niveau/src/commands/noel/noel');
    const noelView = await noelCommand.noelQuestsView('n1');
    assertV2(ui.v2(noelView.container, { files: noelView.files }), 'quêtes de Noël');
    assert.ok(JSON.stringify(noelView.container.toJSON()).includes('Rafraîchir'), 'bouton de rafraîchissement des quêtes de Noël');
    const deck = await prof.cardCollectionView(null, 'v1', 'Test', true);
    assertV2(ui.v2(deck.container, { files: deck.files }), 'cartes');
    const deckJson = JSON.stringify(deck.container.toJSON());
    assert.ok(deckJson.includes('## Tes cartes'), 'le propriétaire voit un titre qui lui est adressé');
    assert.ok(deckJson.includes('Page 1/16'), 'la page actuelle est indiquée par le bouton de navigation');
    assert.ok(deckJson.includes(`prof:cards-count:v1:all`), 'le nombre de cartes est présenté dans le second groupe de boutons');
    assert.ok(deckJson.includes('prof:cards-clear:v1'), 'le propriétaire dispose d’un bouton pour retirer toutes ses cartes');
    assert.ok(!deckJson.includes('Filtre : Toutes'), 'le footer de statistiques est supprimé');
    const anotherDeck = await prof.cardCollectionView(null, 'v1', 'Test', false);
    const anotherDeckJson = JSON.stringify(anotherDeck.container.toJSON());
    assert.ok(anotherDeckJson.includes('## Cartes de Test'), 'un autre visiteur voit le nom du propriétaire');
    assert.ok(!anotherDeckJson.includes('prof:cards-clear:v1'), 'un autre visiteur ne peut pas retirer les cartes du propriétaire');
    const messageCardPage = Math.floor(cardCatalog.sortCards(cardCatalog.CARD_CATALOG)
        .findIndex((entry) => entry.key === 'messages:100') / cardsR.CARD_COLLECTION_PAGE_SIZE);
    const editableDeck = await prof.cardCollectionView(null, 'cards-test', 'Test', true, messageCardPage);
    const editableDeckJson = JSON.stringify(editableDeck.container.toJSON());
    assert.ok(editableDeckJson.includes('card-pick:cards-test'), 'le propriétaire peut sélectionner ses cartes récupérées');
    assert.ok(!editableDeckJson.includes('card-toggle:cards-test'), 'la sélection n’utilise plus de boutons individuels');
    users.getUser('cards-minimal', 'cards-minimal');
    users.setColumns('cards-minimal', { messages: 100 });
    const oneOwnedCardPage = Math.floor(cardCatalog.sortCards(cardCatalog.CARD_CATALOG)
        .findIndex((entry) => entry.key === 'messages:100') / cardsR.CARD_COLLECTION_PAGE_SIZE);
    const oneOwnedCardDeck = await prof.cardCollectionView(null, 'cards-minimal', 'Test', true, oneOwnedCardPage);
    assert.ok(JSON.stringify(oneOwnedCardDeck.container.toJSON()).includes('card-pick:cards-minimal'), 'même une page avec une seule carte récupérée utilise le sélecteur');
    const minimalOwnedKeys = new Set(cards.getCardCollection('cards-minimal', new Set()).cards
        .filter((entry) => entry.owned)
        .map((entry) => entry.definition.key));
    const orderedMinimalKeys = cardCatalog.sortCards(cardCatalog.CARD_CATALOG).map((entry) => entry.key);
    const emptyOwnedPage = Array.from(
        { length: Math.ceil(orderedMinimalKeys.length / cardsR.CARD_COLLECTION_PAGE_SIZE) },
        (_, page) => page,
    ).find((page) => orderedMinimalKeys
        .slice(page * cardsR.CARD_COLLECTION_PAGE_SIZE, (page + 1) * cardsR.CARD_COLLECTION_PAGE_SIZE)
        .every((key) => !minimalOwnedKeys.has(key)));
    assert.notEqual(emptyOwnedPage, undefined, 'il existe une page sans carte récupérée');
    const emptyPageDeck = await prof.cardCollectionView(null, 'cards-minimal', 'Test', true, emptyOwnedPage);
    const emptyPageDeckJson = JSON.stringify(emptyPageDeck.container.toJSON());
    assert.ok(emptyPageDeckJson.includes('card-pick:cards-minimal'), 'le sélecteur reste affiché sur une page sans carte récupérée');
    assert.ok(emptyPageDeckJson.includes('"label":"RANDOM","value":"RANDOM"'), 'une option factice permet de construire le sélecteur vide');
    assert.ok(emptyPageDeckJson.includes('"placeholder":"Aucune carte sur cette page"'), 'le sélecteur vide explique pourquoi il est désactivé');
    assert.ok(emptyPageDeckJson.includes('"disabled":true'), 'le sélecteur vide est désactivé');

    const stableOwnedKeys = new Set(cards.getCardCollection('cards-test', new Set()).cards
        .filter((entry) => entry.owned && !['role', 'account', 'directReply', 'staffReply'].includes(entry.definition.requirement.kind))
        .map((entry) => entry.definition.key));
    const orderedCardKeys = cardCatalog.sortCards(cardCatalog.CARD_CATALOG).map((entry) => entry.key);
    const cardPages = Array.from(
        { length: Math.ceil(orderedCardKeys.length / cardsR.CARD_COLLECTION_PAGE_SIZE) },
        (_, page) => orderedCardKeys.slice(page * cardsR.CARD_COLLECTION_PAGE_SIZE, (page + 1) * cardsR.CARD_COLLECTION_PAGE_SIZE),
    );
    const constrainedPage = cardPages.findIndex((pageKeys, page) =>
        pageKeys.filter((key) => stableOwnedKeys.has(key)).length >= 2
        && cardPages.some((otherPage, otherIndex) => otherIndex !== page && otherPage.some((key) => stableOwnedKeys.has(key))),
    );
    assert.notEqual(constrainedPage, -1, 'les cartes de progression couvrent une page avec au moins deux cartes et une autre page');
    const constrainedPageKeys = cardPages[constrainedPage].filter((key) => stableOwnedKeys.has(key));
    const outsidePageKey = cardPages
        .filter((_, page) => page !== constrainedPage)
        .flat()
        .find((key) => stableOwnedKeys.has(key))!;
    cards.setSelectedCards('cards-test', [constrainedPageKeys[0], outsidePageKey]);
    const limitedDeck = await prof.cardCollectionView(null, 'cards-test', 'Test', true, constrainedPage);
    const limitedDeckJson = JSON.stringify(limitedDeck.container.toJSON());
    assert.ok(limitedDeckJson.includes('"max_values":2'), 'une carte équipée sur une autre page libère deux choix sur la page courante');
    assert.ok(limitedDeckJson.includes(`prof:cards-clear:cards-test:${constrainedPage}:all`), 'le bouton de retrait global est présent dans le deck');
    await prof.handleComponent({
        customId: `prof:cards-clear:cards-test:${constrainedPage}:all`,
        user: { id: 'cards-test' },
        guild: null,
        client: { users: { cache: new Map() } },
        isButton: () => true,
        isStringSelectMenu: () => false,
        isModalSubmit: () => false,
        deferUpdate: async () => undefined,
        editReply: async () => undefined,
    } as never);
    assert.deepEqual(cards.getCardCollection('cards-test').selected, [], 'le bouton retire toutes les cartes équipées');

    let memberFetchCount = 0;
    const cachedMember = { roles: { cache: new Map() } };
    const cachedGuild = {
        members: {
            cache: new Map([['cards-minimal', cachedMember]]),
            fetch: async () => { memberFetchCount++; return cachedMember; },
        },
    } as never;
    await prof.cardCollectionView(cachedGuild, 'cards-minimal', 'Test', true, 0, 'owned');
    assert.equal(memberFetchCount, 0, 'la navigation utilise les rôles déjà en cache au lieu de refaire un appel réseau');
    const oneOwnedFilteredDeck = await prof.cardCollectionView(null, 'cards-minimal', 'Test', true, 0, 'owned');
    const filteredJson = JSON.stringify(oneOwnedFilteredDeck.container.toJSON());
    const customIds = filteredJson.match(/"custom_id":"[^"]+"/g)?.map((entry) => entry.slice(13, -1)) ?? [];
    assert.equal(new Set(customIds).size, customIds.length, 'les boutons précédent/suivant gardent des identifiants uniques sur une seule page');
    let pageModal: { toJSON(): unknown } | undefined;
    await prof.handleComponent({
        customId: 'prof:cards-jump:cards-minimal:0:owned',
        user: { id: 'cards-minimal' },
        guild: null,
        client: { users: { cache: new Map() } },
        isButton: () => true,
        isStringSelectMenu: () => false,
        isModalSubmit: () => false,
        showModal: async (modal: { toJSON(): unknown }) => { pageModal = modal; },
    } as never);
    assert.ok(JSON.stringify(pageModal?.toJSON()).includes('cards-page-modal:cards-minimal:owned'), 'le bouton Page ouvre le modal pour le filtre courant');
    let modalReply: unknown;
    await prof.handleComponent({
        customId: 'prof:cards-page-modal:cards-minimal:all',
        user: { id: 'cards-minimal' },
        guild: null,
        client: { users: { cache: new Map() } },
        isButton: () => false,
        isStringSelectMenu: () => false,
        isModalSubmit: () => true,
        fields: { getTextInputValue: () => '999' },
        deferUpdate: async () => undefined,
        editReply: async (payload: unknown) => { modalReply = payload; },
    } as never);
    assert.ok(JSON.stringify(modalReply).includes('Page 16/16'), 'un numéro supérieur au maximum ouvre la dernière page');
    await prof.handleComponent({
        customId: `prof:card-toggle:cards-minimal:${oneOwnedCardPage}:all:${encodeURIComponent('messages:100')}`,
        user: { id: 'cards-minimal' },
        guild: null,
        client: { users: { cache: new Map(), fetch: async () => ({ username: 'Test' }) } },
        isButton: () => true,
        isStringSelectMenu: () => false,
        deferUpdate: async () => undefined,
        editReply: async () => undefined,
    } as never);
    assert.deepEqual(cards.getCardCollection('cards-minimal').selected, ['messages:100'], 'le bouton de sélection ajoute bien la carte au profil');
    const profileWithSelectedCard = await prof.profileView({
        users: {
            cache: new Map(),
            fetch: async () => ({ globalName: 'Test', username: 'Test', displayAvatarURL: () => '' }),
        },
    } as never, null, 'cards-minimal', 'cards-minimal');
    assertV2(ui.v2(profileWithSelectedCard.container, { files: profileWithSelectedCard.files }), 'profil avec aperçu de carte');
    const insufficientRankView = prof.rankView('v1');
    assertV2(ui.v2(insufficientRankView), 'rang');
    const money = (require('../niveau/src/commands/_shared') as typeof import('../niveau/src/commands/_shared')).money;
    assert.ok(JSON.stringify(insufficientRankView.toJSON()).includes(`Acheter Platine (${money(50_000)})`));
    users.setColumns('v1', { starss: 60_000 });
    const affordableRankView = prof.rankView('v1');
    assert.ok(JSON.stringify(affordableRankView.toJSON()).includes(`Il vous restera ${money(10_000)}`));
    assertV2(ui.ok('ok'), 'ok');
    assertV2(ui.fail('ko'), 'fail');
    assertV2(ui.v2(ui.card({ image: 'profil.png', rows: [ui.row(new (require('discord.js').ButtonBuilder)().setCustomId('a').setLabel('a').setStyle(2))] as never })), 'profil');
    assertV2(ui.v2(noel.renderCommonCard(1)), 'quête commune');
    const fake = {
        id: '1', name: 'Salon de test', userLimit: 5, guild: { id: 'g' },
        permissionOverwrites: { cache: new Map() }, members: new Map([['a', { user: { bot: false } }]]),
    } as never;
    assertV2(ui.v2(panel.panelCard(fake, 'owner')), 'panneau Temp Voice');
});

// ───────────── Canvas ─────────────
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const isPng = (b: Buffer): boolean => b.subarray(0, 4).equals(PNG);

test('Canvas : tous les rendus produisent un PNG (sans aucun asset fourni)', async () => {
    const noelR = require('../niveau/src/render/noel') as typeof import('../niveau/src/render/noel');
    const shopR = require('../niveau/src/render/shop') as typeof import('../niveau/src/render/shop');
    const lbR = require('../niveau/src/render/leaderboard') as typeof import('../niveau/src/render/leaderboard');
    const grpR = require('../niveau/src/render/group') as typeof import('../niveau/src/render/group');
    const annR = require('../niveau/src/render/announce') as typeof import('../niveau/src/render/announce');
    const qR = require('../niveau/src/render/quests') as typeof import('../niveau/src/render/quests');
    const cardsR = require('../niveau/src/render/cards') as typeof import('../niveau/src/render/cards');
    const statuses = Array<import('../niveau/src/render/noel').DayStatus>(24).fill('future');
    const emblem = { key: 'or', color: '#FFD700', name: 'Or' };
    const cardSamples = cardCatalog.sortCards(cardCatalog.CARD_CATALOG).slice(0, cardsR.CARD_COLLECTION_PAGE_SIZE)
        .map((definition, index) => ({ definition, owned: index % 2 === 0 }));
    const out = await Promise.all([
        noelR.renderNoelCommon({ day: 1, days: 24, title: 'Envoyer 500 messages', value: 120, goal: 500, unit: 'messages', mode: 'reach', status: 'open', statuses, yellow: 0 }),
        noelR.renderNoelCommon({ day: 14, days: 24, title: 'Moins de 5 messages vocaux', value: 9, goal: 5, unit: 'messages vocaux', mode: 'limit', status: 'failed', statuses, yellow: 0 }),
        noelR.renderNoelCommon({ day: 16, days: 24, title: 'Réactions', value: 31.5, goal: 30, unit: '%', mode: 'final', status: 'success', statuses, yellow: 1 }),
        noelR.renderSleigh({ yellow: 24, days: 24, statuses, mine: 3, projected: 3, totalRed: 10 }),
        noelR.renderNoelQuests({ red: 0, slots: [{ title: 'Quête', progress: 0, goal: 10, starss: 5000, red: 1 }], achievements: [{ slug: 'ach-msg50', label: 'x', owned: false }] }),
        shopR.renderShop(0, [{ slug: 'icon-boost-xp', name: 'Boost X2 XP', price: 50_000, state: 'poor', detail: 'x' }]),
        lbR.renderLeaderboard({ title: 'Test', accent: '#fff', rows: [] }),
        lbR.renderLeaderboard({ title: 'Test', accent: '#fff', rows: [{ name: 'A', value: '1', ratio: 1 }] }),
        grpR.renderGroup({ name: 'G', level: 0, maxLevel: 50, into: 0, next: 100, totalTp: 0, bonusPct: 0, members: [{ name: 'A', tp: 0, owner: true }] }),
        annR.renderLevelUp({ name: 'A', level: 3, ratio: 0.5, blocked: false, rank: emblem }),
        annR.renderRankUp({ name: 'A', rank: emblem }),
        annR.renderStreak({ name: 'A', streak: 12, reward: 1000, rank: emblem }),
        annR.renderQuestComplete({ name: 'A', title: 'Envoyer 100 messages', rarityLabel: 'Rare', rarityColor: '#3B82F6', starss: 5000, rank: emblem }),
        qR.renderQuests({ name: 'A', totalPct: 0, totalDone: 0, total: 44, rows: [] }),
        cardsR.renderCardCollection(cardSamples),
    ]);
    out.forEach((b, i) => assert.ok(isPng(b), `rendu #${i} n'est pas un PNG`));
});

test('Cartes Canvas : conserve la position et le total du catalogue avec le filtre récupérées', async () => {
    const canvas = require('canvas') as typeof import('canvas');
    const cardsR = require('../niveau/src/render/cards') as typeof import('../niveau/src/render/cards');
    const catalogue = cardCatalog.sortCards(cardCatalog.CARD_CATALOG)
        .map((definition) => ({ definition, owned: true }));
    const drawnTexts: string[] = [];
    const prototype = canvas.CanvasRenderingContext2D.prototype;
    const originalFillText = prototype.fillText;
    const christmasCard = catalogue.find((entry) => entry.definition.title.startsWith('🎄'))!;
    prototype.fillText = function (text, x, y, maxWidth) {
        drawnTexts.push(text);
        if (maxWidth === undefined) return originalFillText.call(this, text, x, y);
        return originalFillText.call(this, text, x, y, maxWidth);
    };
    try {
        await cardsR.renderCardCollection([catalogue[24], christmasCard], catalogue);
    } finally {
        prototype.fillText = originalFillText;
    }

    assert.ok(drawnTexts.includes('025/125'), 'le numéro de carte correspond à sa position réelle dans le catalogue');
    assert.ok(drawnTexts.some((text) => text.startsWith('N° 025')), 'le numéro affiché sur la carte utilise aussi sa position réelle');
    assert.ok(!drawnTexts.some((text) => text.includes('🎄')), 'les emojis des titres sont dessinés en image plutôt qu’en glyphe monochrome');

    const profileR = require('../niveau/src/render/profile') as typeof import('../niveau/src/render/profile');
    const profileTitleTexts: string[] = [];
    prototype.fillText = function (text, x, y, maxWidth) {
        profileTitleTexts.push(text);
        if (maxWidth === undefined) return originalFillText.call(this, text, x, y);
        return originalFillText.call(this, text, x, y, maxWidth);
    };
    try {
        await profileR.renderProfile({
            user: users.getUser('card-emoji-profile'),
            displayName: 'Test',
            avatarUrl: '',
            group: null,
            cards: [christmasCard],
        });
    } finally {
        prototype.fillText = originalFillText;
    }
    assert.ok(!profileTitleTexts.some((text) => text.includes('🎄')), 'le titre de Noël du profil utilise aussi le Twemoji SVG');

    const oneCard = await canvas.loadImage(await cardsR.renderCardCollection([catalogue[0]], catalogue));
    const fullPage = await canvas.loadImage(await cardsR.renderCardCollection(catalogue.slice(0, cardsR.CARD_COLLECTION_PAGE_SIZE), catalogue));
    assert.deepEqual([oneCard.width, oneCard.height], [fullPage.width, fullPage.height], 'le format et la taille des cartes restent identiques quelle que soit la quantité');
    const cornerProbe = canvas.createCanvas(oneCard.width, oneCard.height).getContext('2d');
    cornerProbe.drawImage(oneCard, 0, 0);
    assert.equal(cornerProbe.getImageData(0, 0, 1, 1).data[3], 0, 'les marges sont transparentes pour éviter que Discord ne coupe les cartes');
    assert.ok(cornerProbe.getImageData(40, 40, 1, 1).data[3] > 0, 'une collection part de la position en haut à gauche de la grille');
});

test('Boutique : bouton d’achat désactivé si fonds insuffisants ou en recharge', async () => {
    const shop = require('../niveau/src/commands/core/boutique') as typeof import('../niveau/src/commands/core/boutique');
    const eco2 = eco;
    assert.equal(shop.shopState(0, 0), 'poor');
    assert.equal(shop.shopState(50_000, 0), 'ready');
    assert.equal(shop.shopState(1_000_000, Date.now()), 'cooldown');
    users.getUser('sh1', 'sh1');
    users.setColumns('sh1', { starss: 10 });
    const view = await shop.shopView('sh1');
    const json = view.container.toJSON() as unknown as { components: RawComponent[] };
    const buttons: Array<{ disabled?: boolean }> = [];
    const walk = (c: RawComponent & { disabled?: boolean }): void => { if (c.type === 2) buttons.push(c); c.components?.forEach(walk); if (c.accessory) walk(c.accessory as never); };
    json.components.forEach(walk);
    assert.equal(buttons.length, 2);
    assert.ok(buttons.every((b) => b.disabled === true), 'les 2 boutons doivent être désactivés (10 starss)');
    eco2.grantStarss('sh1', 200_000);
    const view2 = await shop.shopView('sh1');
    const buttons2: Array<{ disabled?: boolean }> = [];
    const walk2 = (c: RawComponent & { disabled?: boolean }): void => { if (c.type === 2) buttons2.push(c); c.components?.forEach(walk2); if (c.accessory) walk2(c.accessory as never); };
    (view2.container.toJSON() as unknown as { components: RawComponent[] }).components.forEach(walk2);
    assert.ok(buttons2.every((b) => !b.disabled), 'les 2 boutons doivent être actifs avec 200 010 starss');
    assertV2(ui_v2(view2.container), 'boutique');
});

test('Déploiement slash : libère une place obsolète avant de créer /noel', async () => {
    const commandLoader = require('../niveau/src/loader/command-loader') as typeof import('../niveau/src/loader/command-loader');
    const deployer = require('../niveau/src/loader/deploy-commands') as typeof import('../niveau/src/loader/deploy-commands');
    const previousEnv = {
        CLIENT_ID: process.env.CLIENT_ID,
        GUILD_ID: process.env.GUILD_ID,
        BLZ_MAIN_GUILD_ID: process.env.BLZ_MAIN_GUILD_ID,
    };
    process.env.CLIENT_ID = 'deploy-test-app';
    process.env.GUILD_ID = '';
    process.env.BLZ_MAIN_GUILD_ID = '';

    try {
        commandLoader.loadCommands();
        const names = commandLoader.commandPayloads().map((payload) => payload.name);
        assert.ok(names.includes('noel'));
        const obsoleteName = [...deployer.OBSOLETE_COMMAND_NAMES].find((name) => !names.includes(name));
        assert.ok(obsoleteName);

        const activeNames = new Set<string>();
        const events: string[] = [];
        const existing: Array<{
            name: string;
            equals: () => boolean;
            delete: () => Promise<void>;
        }> = [];
        const addExisting = (name: string): void => {
            activeNames.add(name);
            existing.push({
                name,
                equals: () => true,
                delete: async () => {
                    activeNames.delete(name);
                    events.push(`delete:${name}`);
                },
            });
        };
        for (const name of names) {
            if (name !== 'noel') addExisting(name);
        }
        addExisting(obsoleteName);
        for (let i = 0; activeNames.size < 100; i++) addExisting(`legacy-test-${i}`);

        const client = {
            isReady: () => true,
            application: {
                id: 'deploy-test-app',
                commands: {
                    fetch: async () => existing,
                    create: async (body: { name: string }) => {
                        if (activeNames.size >= 100) throw new Error('Maximum number of application commands reached (100)');
                        activeNames.add(body.name);
                        events.push(`create:${body.name}`);
                    },
                },
            },
            guilds: { cache: new Map() },
        };

        await deployer.deployCommands(client as never);

        assert.equal(activeNames.size, 100);
        assert.ok(activeNames.has('noel'));
        assert.ok(events.indexOf(`delete:${obsoleteName}`) < events.indexOf('create:noel'));
    } finally {
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
});
function ui_v2(c: import('discord.js').ContainerBuilder): { components: Array<{ toJSON(): unknown }>; flags: number } {
    return (require('../niveau/src/ui/containers') as typeof import('../niveau/src/ui/containers')).v2(c, { ephemeral: true });
}