// DESTINATION: niveau/src/database/database.ts  (remplace database.js)
// Nouvelle base « blzbot.v2.sqlite » : l'ancienne blzbot.sqlite n'est plus utilisée (voir scripts/migrate-legacy.ts).
import path from 'node:path';
import Database from 'better-sqlite3';
import { resolveDatabasePath } from '../../../utils/database-path';
import { SCHEMA } from './schema';

const dbPath = resolveDatabasePath(path.join(__dirname, 'blzbot.v2.sqlite'));
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');
db.exec(SCHEMA);

db.transaction(() => {
    const migrationKey = 'rank_index_sans_rang_v1';
    const applied = db.prepare('SELECT value FROM meta WHERE key = ?').get(migrationKey);
    if (applied) return;

    db.prepare(`
        UPDATE users
        SET rank_index = CASE
            WHEN rank_index = 0 AND level < 5 THEN 0
            ELSE rank_index + 1
        END
    `).run();
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run(migrationKey, '1');
})();

db.transaction(() => {
    const migrationKey = 'card_reactions_v1';
    const applied = db.prepare('SELECT value FROM meta WHERE key = ?').get(migrationKey);
    if (applied) return;

    const cardStatsColumns = db.prepare('PRAGMA table_info(user_card_stats)').all() as Array<{ name: string }>;
    if (!cardStatsColumns.some((column) => column.name === 'reactions')) {
        db.exec('ALTER TABLE user_card_stats ADD COLUMN reactions INTEGER NOT NULL DEFAULT 0');
    }
    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run(migrationKey, '1');
})();

// `export =` : les modules JS conservés (salons privés, musique, compte à rebours)
// font toujours `require('../database/database')` et récupèrent directement la base.
export = db;
