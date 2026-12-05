// DESTINATION: niveau/src/bootstrap/load-env.ts
// À importer EN PREMIER dans index.ts : charge le .env (normal ou Insider) avant tout autre module.
import path from 'node:path';
import dotenv from 'dotenv';
import { resolveDotenvPath, PEBBLE_HOST_ENV_PATH, applyTestGuildOverride } from '../../../blzbot-env';

const root = path.join(__dirname, '..', '..', '..');
const insider = ['1', 'true', 'yes', 'on'].includes(String(process.env.BLZ_INSIDER_MODE || '').toLowerCase());

dotenv.config({
    path: insider
        ? path.join(root, '.insider.env')
        : resolveDotenvPath(path.join(root, '.env'), PEBBLE_HOST_ENV_PATH, path.join(process.cwd(), '.env')),
    quiet: true,
});
applyTestGuildOverride();

function reportProcessError(error: unknown, source: string): void {
    try {
        const logger = require('../utils/logger') as { report(error: unknown, context: { source: string }): { id: string } };
        logger.report(error, { source });
    } catch (reportError) {
        console.error(`[niveau] Impossible d’enregistrer ${source}:`, reportError);
        console.error(`[niveau] ${source}:`, error);
    }
}

// Gardes anti-crash : on log sans tuer le process.
process.on('unhandledRejection', (reason) => {
    const text = String((reason as Error)?.stack || (reason as Error)?.message || reason || '');
    if (process.env.BLZ_COMPACT_LOG === '1' && /SQLITE_CONSTRAINT|UNIQUE constraint failed/i.test(text)) return;
    reportProcessError(reason, 'unhandledRejection');
});
process.on('uncaughtException', (err) => {
    reportProcessError(err, 'uncaughtException');
});
