// DESTINATION: scripts/migrate-legacy.ts
/**
 * Migration UNIQUE vers la nouvelle base (« blzbot.v2.sqlite »).
 * - L'économie / niveaux / quêtes / guildes / items de l'ancienne base sont volontairement ABANDONNÉS (reset complet).
 * - Seules les préférences de nom des salons Temp Voice sont recopiées.
 *
 * Usage : tsx scripts/migrate-legacy.ts            (base de prod)
 *         BLZ_INSIDER_MODE=1 tsx scripts/migrate-legacy.ts   (base Insider)
 * L'ancienne base n'est JAMAIS modifiée ni supprimée : renomme-la toi-même en .bak une fois satisfait.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDatabasePath } from '../utils/database-path';

const legacyPath = resolveDatabasePath(path.join(__dirname, '..', 'niveau', 'src', 'database', 'blzbot.sqlite'));
if (!fs.existsSync(legacyPath)) {
    console.log(`Aucune ancienne base trouvée (${legacyPath}) : rien à migrer.`);
    process.exit(0);
}

// Importer la base crée la nouvelle (blzbot.v2.sqlite) avec le schéma complet.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const db = require('../niveau/src/database/database') as import('better-sqlite3').Database;
db.exec(`ATTACH DATABASE '${legacyPath.replace(/'/g, "''")}' AS legacy`);

const tables: Array<{ name: string; cols: string }> = [
    { name: 'private_voice_room_prefs', cols: 'guild_id, user_id, channel_name, updated_ms' },
];

for (const t of tables) {
    const exists = db.prepare("SELECT 1 FROM legacy.sqlite_master WHERE type='table' AND name = ?").get(t.name);
    if (!exists) { console.log(`- ${t.name} : absente de l'ancienne base, ignorée`); continue; }
    const res = db.prepare(`INSERT OR IGNORE INTO main.${t.name} (${t.cols}) SELECT ${t.cols} FROM legacy.${t.name}`).run();
    console.log(`✔ ${t.name} : ${res.changes} ligne(s) recopiée(s)`);
}
db.exec('DETACH DATABASE legacy');
console.log('\nTerminé. Ancienne base conservée intacte :', legacyPath);
