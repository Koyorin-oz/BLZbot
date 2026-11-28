// DESTINATION: utils/database-path.ts  (remplace utils/database-path.js)
import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.join(__dirname, '..');
const DEFAULT_INSIDER_DATABASE_DIR = path.join(REPO_ROOT, 'niveau', 'src', 'database', 'insider');

export function isInsiderMode(): boolean {
    return ['1', 'true', 'yes', 'on'].includes(String(process.env.BLZ_INSIDER_MODE || '').toLowerCase());
}

/** En mode Insider, les bases SQLite sont isolées dans un dossier dédié. */
export function resolveDatabasePath(defaultPath: string): string {
    if (!isInsiderMode()) return defaultPath;
    const configuredDir = String(process.env.BLZ_INSIDER_DATABASE_DIR || '').trim();
    const databaseDir = configuredDir ? path.resolve(REPO_ROOT, configuredDir) : DEFAULT_INSIDER_DATABASE_DIR;
    fs.mkdirSync(databaseDir, { recursive: true });
    return path.join(databaseDir, path.basename(defaultPath));
}
