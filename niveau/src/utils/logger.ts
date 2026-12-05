// DESTINATION: niveau/src/utils/logger.ts   (remplace logger.js)
import path from 'node:path';
import { recordErrorReport, type ErrorReport, type ErrorReportContext } from '../services/error-reports';

const LEVELS = { NONE: 0, ERROR: 1, WARN: 2, INFO: 3, DEBUG: 4 } as const;
type LevelName = keyof typeof LEVELS;
type EmitLevel = 'error' | 'warn' | 'info' | 'debug';

const isLevel = (v: string | undefined): v is LevelName => !!v && v in LEVELS;

function resolveLogLevel(): number {
    if (process.env.BLZ_COMPACT_LOG === '1') {
        const child = process.env.BLZ_CHILD_LOG_LEVEL;
        return isLevel(child) ? LEVELS[child] : LEVELS.ERROR;
    }
    const name = process.env.LOG_LEVEL;
    return isLevel(name) ? LEVELS[name] : LEVELS.INFO;
}

const currentLevel = resolveLogLevel();
const compact = process.env.BLZ_COMPACT_LOG === '1';

interface BlzLog { blzError(tag: string, msg: string): void; blzWarn(tag: string, msg: string): void }
let blz: BlzLog | null = null;
if (compact) {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        blz = require(path.join(__dirname, '..', '..', '..', 'blz-log.js')) as BlzLog;
    } catch {
        blz = null;
    }
}

function emit(level: EmitLevel, message: string, args: unknown[]): void {
    const extra = args.length ? ` ${args.map((a) => ((a as Error)?.message ? (a as Error).message : String(a))).join(' ')}` : '';
    const msg = `${message}${extra}`.trim();
    if (!msg) return;
    if (compact && blz) {
        if (level === 'error') blz.blzError('niveau', msg);
        else if (level === 'warn') blz.blzWarn('niveau', msg);
        return; // compact : pas de spam info / debug
    }
    const prefix = level === 'error' ? '[ERROR]' : level === 'warn' ? '[WARN]' : level === 'debug' ? '[DEBUG]' : '[INFO]';
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    fn(`${prefix} ${msg}`);
}

function fullErrorText(message: string, args: unknown[]): string {
    const extra = args.map((arg) => arg instanceof Error ? arg.stack || arg.message : String(arg));
    return [message, ...extra].filter(Boolean).join(' ');
}

function logError(message: string, args: unknown[]): void {
    try {
        recordErrorReport(fullErrorText(message, args));
    } catch (error) {
        console.error('[ERROR] Impossible d’enregistrer le rapport d’erreur :', error);
    }
    if (currentLevel >= LEVELS.ERROR) emit('error', message, args);
}

const logger = {
    error: (message: string, ...args: unknown[]): void => { logError(message, args); },
    report: (error: unknown, context: ErrorReportContext = {}): ErrorReport => {
        const report = recordErrorReport(error, context);
        if (currentLevel >= LEVELS.ERROR) emit('error', `[${report.id}] ${report.stack}`, []);
        return report;
    },
    warn: (message: string, ...args: unknown[]): void => { if (currentLevel >= LEVELS.WARN) emit('warn', message, args); },
    info: (message: string, ...args: unknown[]): void => { if (currentLevel >= LEVELS.INFO) emit('info', message, args); },
    debug: (message: string, ...args: unknown[]): void => { if (currentLevel >= LEVELS.DEBUG) emit('debug', message, args); },
};

export = logger;
