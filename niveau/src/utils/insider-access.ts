// DESTINATION: niveau/src/utils/insider-access.ts  (remplace insider-access.js — LOGIQUE INCHANGÉE)
import fs from 'node:fs';
import path from 'node:path';
import { Client, Events, Interaction } from 'discord.js';
import { fail } from '../ui/containers';
import logger = require('./logger');

const INSIDER_USERS_PATH = path.join(__dirname, '..', '..', 'data', 'insider-users.json');
const DISCORD_USER_ID_PATTERN = /^\d{17,20}$/;
const reportedAllowlistErrors = new Set<string>();

interface InsiderDatabase { acceptedUserIds: string[] }

function reportAllowlistError(message: string): void {
    if (reportedAllowlistErrors.has(message)) return;
    reportedAllowlistErrors.add(message);
    logger.error(`[insider] Liste des utilisateurs acceptés indisponible : ${message}`);
}

export function initializeInsiderAllowlist(databasePath: string = INSIDER_USERS_PATH): boolean {
    try {
        fs.mkdirSync(path.dirname(databasePath), { recursive: true });
        fs.writeFileSync(databasePath, `${JSON.stringify({ acceptedUserIds: [] }, null, 2)}\n`, { flag: 'wx' });
        logger.warn(`[insider] Liste d’accès créée vide : ${databasePath}. Ajoute les IDs autorisés dans acceptedUserIds.`);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
            reportAllowlistError((error as Error).message);
            return false;
        }
    }
    return true;
}

export function isInsiderMode(): boolean {
    return ['1', 'true', 'yes', 'on'].includes(String(process.env.BLZ_INSIDER_MODE || '').toLowerCase());
}

export function readInsiderUserIds(databasePath: string = INSIDER_USERS_PATH): string[] {
    const database = JSON.parse(fs.readFileSync(databasePath, 'utf8')) as Partial<InsiderDatabase> | null;
    if (
        !database || typeof database !== 'object' || !Array.isArray(database.acceptedUserIds) ||
        !database.acceptedUserIds.every((id) => typeof id === 'string' && DISCORD_USER_ID_PATTERN.test(id))
    ) {
        throw new Error('format attendu : {"acceptedUserIds":["ID Discord"]}');
    }
    return [...new Set(database.acceptedUserIds)];
}

export function isInsiderUserAllowed(userId: unknown, databasePath: string = INSIDER_USERS_PATH): boolean {
    if (!DISCORD_USER_ID_PATTERN.test(String(userId || ''))) return false;
    try {
        return readInsiderUserIds(databasePath).includes(String(userId));
    } catch (error) {
        reportAllowlistError((error as Error).message);
        return false;
    }
}

function writeInsiderUserIds(userIds: string[], databasePath: string = INSIDER_USERS_PATH): void {
    if (!Array.isArray(userIds) || !userIds.every((id) => typeof id === 'string' && DISCORD_USER_ID_PATTERN.test(id))) {
        throw new Error('Chaque utilisateur doit avoir un ID Discord valide.');
    }
    fs.writeFileSync(databasePath, `${JSON.stringify({ acceptedUserIds: [...new Set(userIds)] }, null, 2)}\n`);
}

export function addInsiderUser(userId: string, databasePath: string = INSIDER_USERS_PATH): boolean {
    if (!DISCORD_USER_ID_PATTERN.test(String(userId || ''))) throw new Error('ID Discord invalide.');
    const userIds = readInsiderUserIds(databasePath);
    if (userIds.includes(userId)) return false;
    writeInsiderUserIds([...userIds, userId], databasePath);
    return true;
}

export function removeInsiderUser(userId: string, databasePath: string = INSIDER_USERS_PATH): boolean {
    const userIds = readInsiderUserIds(databasePath);
    if (!userIds.includes(userId)) return false;
    writeInsiderUserIds(userIds.filter((id) => id !== userId), databasePath);
    return true;
}

function reportInteractionReplyError(error: unknown): void {
    const e = error as { code?: unknown; rawError?: { code?: unknown } };
    const code = e?.code || e?.rawError?.code;
    if (code === 10062 || code === '10062') {
        logger.warn('[insider] Interaction expirée avant le refus (Discord 10062).');
        return;
    }
    logger.error('[insider] Impossible de refuser l’interaction:', error);
}

/** Refuse toute interaction d'un utilisateur hors liste, AVANT qu'un listener (ou collector) ne la voie. */
export function installInsiderInteractionGate(client: Client, databasePath: string = INSIDER_USERS_PATH): void {
    if (!isInsiderMode()) return;
    initializeInsiderAllowlist(databasePath);

    const emit = client.emit;
    client.emit = function (this: Client, event: string | symbol, ...args: unknown[]): boolean {
        const interaction = args[0] as Interaction | undefined;
        if (event === Events.InteractionCreate && !isInsiderUserAllowed(interaction?.user?.id, databasePath)) {
            try {
                if (!interaction?.isAutocomplete?.() && !interaction?.isRepliable?.()) return false;
                const response = interaction.isAutocomplete()
                    ? interaction.respond([])
                    : interaction.reply(fail('Tu ne fais pas partie du programme BLZ Insider.') as never);
                Promise.resolve(response).catch((error) => reportInteractionReplyError(error));
            } catch (error) {
                reportInteractionReplyError(error);
            }
            return false;
        }
        return (emit as (...a: unknown[]) => boolean).call(this, event, ...args);
    } as Client['emit'];
}
