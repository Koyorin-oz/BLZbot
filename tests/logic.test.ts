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
const prog = require('../niveau/src/services/progression') as typeof import('../niveau/src/services/progression');
const users = require('../niveau/src/services/users') as typeof import('../niveau/src/services/users');
const groups = require('../niveau/src/services/groups') as typeof import('../niveau/src/services/groups');
const quests = require('../niveau/src/services/quests/service') as typeof import('../niveau/src/services/quests/service');
const qdefs = require('../niveau/src/services/quests/definitions') as typeof import('../niveau/src/services/quests/definitions');
const streak = require('../niveau/src/services/streak') as typeof import('../niveau/src/services/streak');
const eco = require('../niveau/src/services/economy') as typeof import('../niveau/src/services/economy');
const noelCfg = require('../niveau/src/services/noel/config') as typeof import('../niveau/src/services/noel/config');
const noel = require('../niveau/src/services/noel/service') as typeof import('../niveau/src/services/noel/service');
const mini = require('../niveau/src/services/minigames') as typeof import('../niveau/src/services/minigames');
const db = require('../niveau/src/database/database') as import('better-sqlite3').Database;

const noQuestRewards = (id: string) => db.prepare('DELETE FROM quest_state WHERE user_id = ?').run(id);

test('rangs : table d\'XP', () => {
    assert.equal(ranks.totalXpToReach(500), 3_022_275); // (la doc annonçait 3 052 125 : erreur de calcul)
    assert.deepEqual([1, 2, 5, 6, 10, 11, 16, 51, 61, 401, 451, 501].map(ranks.xpCostOfLevel), [10, 20, 50, 75, 75, 100, 150, 500, 750, 12000, 15000, 30000]);
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(10)].name, 'Bronze');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(11)].name, 'Argent');
    assert.equal(ranks.RANKS[ranks.rankIndexForLevel(501)].name, 'STAR');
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
    assert.equal(u.rank_index, 1);
    assert.equal(u.pending_xp, 0);
    assert.ok(u.level >= 11);
});

test('progression : conditions supplémentaires (messages) pour passer Platine', () => {
    users.getUser('p2', 'p2');
    users.setColumns('p2', { rank_index: 2, level: 30, xp: 250, starss: 60_000, messages: 10 });
    const bad = prog.promote('p2', quests.getQuestStats('p2'));
    assert.equal(bad.ok, false);
    users.setColumns('p2', { messages: 300 });
    assert.equal(prog.promote('p2', quests.getQuestStats('p2')).ok, true);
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

test('Containers : profil, quêtes, succès, rang, boutique, groupe, Noël, Temp Voice', () => {
    const ui = require('../niveau/src/ui/containers') as typeof import('../niveau/src/ui/containers');
    const prof = require('../niveau/src/commands/core/profil') as typeof import('../niveau/src/commands/core/profil');
    const panel = require('../niveau/src/services/tempvoice/panel') as typeof import('../niveau/src/services/tempvoice/panel');
    users.getUser('v1', 'v1');
    users.setColumns('v1', { rank_index: 2, level: 30, xp: 250 });
    assertV2(ui.v2(prof.questsView('v1', 'Test', true)), 'quêtes');
    assertV2(ui.v2(prof.achievementsView('v1', 'Test', true)), 'succès');
    assertV2(ui.v2(prof.rankView('v1')), 'rang');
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
