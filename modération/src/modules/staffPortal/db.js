'use strict';
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.resolve(__dirname, '../../../staff_portal.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS staff_ranks (user_id TEXT PRIMARY KEY, rank_key TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS stat_messages (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, dirty INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, bucket));
CREATE TABLE IF NOT EXISTS stat_voice (user_id TEXT NOT NULL, bucket INTEGER NOT NULL, seconds INTEGER NOT NULL, dirty INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, bucket));
CREATE TABLE IF NOT EXISTS ticket_act (ticket_id TEXT NOT NULL, user_id TEXT NOT NULL, handled_at INTEGER, interacted_at INTEGER,
  public_messages INTEGER NOT NULL DEFAULT 0, thread_messages INTEGER NOT NULL DEFAULT 0, dirty INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (ticket_id, user_id));
CREATE TABLE IF NOT EXISTS sanction_msgs (message_id TEXT PRIMARY KEY, sanction_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sanction_threads (thread_id TEXT PRIMARY KEY, sanction_id INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
`);

const kvGet = db.prepare('SELECT value FROM kv WHERE key = ?');
const kvSet = db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

module.exports = {
    db,
    kvGet: (k) => kvGet.get(k)?.value ?? null,
    kvSet: (k, v) => kvSet.run(k, String(v)),
};
