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

// `export =` : les modules JS conservés (salons privés, musique, compte à rebours)
// font toujours `require('../database/database')` et récupèrent directement la base.
export = db;
