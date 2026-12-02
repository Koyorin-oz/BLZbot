/**
 * Préférences des joueurs (/parametres).
 * Pas de ligne en base = activé, pour préserver les comportements par défaut sans migration.
 */
import db from '../database/database';

export type SettingKey =
    | 'show_rank_role'
    | 'notify_rank_up'
    | 'notify_level_up'
    | 'notify_streak'
    | 'notify_group_invite'
    | 'notify_quest_complete'
    | 'notify_minigame_invite';

export interface SettingDef { id: SettingKey; label: string; description: string }

/** Même ordre / mêmes textes qu'avant ; « Guilde » devient « Groupe ». Échanges et dettes n'existent plus. */
export const SETTINGS: SettingDef[] = [
    { id: 'show_rank_role', label: 'Rôle de rang', description: 'Afficher automatiquement le rôle correspondant à votre rang.' },
    { id: 'notify_rank_up', label: 'Notifications de Rang', description: 'Me mentionner lorsque je monte d\'un rang' },
    { id: 'notify_level_up', label: 'Notifications de Niveau', description: 'Me mentionner lorsque je monte d\'un level' },
    { id: 'notify_streak', label: 'Notifications de Streak', description: 'Me mentionner lorsque je prends une streak / streak perdue' },
    { id: 'notify_group_invite', label: 'Invitations de Groupe', description: 'Me mentionner lorsque je reçois une invitation de groupe' },
    { id: 'notify_quest_complete', label: 'Quêtes Terminées', description: 'Me mentionner lorsque je termine une quête' },
    { id: 'notify_minigame_invite', label: 'Invitations Mini-jeu', description: 'Me mentionner lorsque quelqu\'un m\'invite en mini jeu' },
];

const KEYS = new Set<string>(SETTINGS.map((s) => s.id));

function assertKey(key: string): asserts key is SettingKey {
    if (!KEYS.has(key)) throw new Error(`Setting invalide : ${key}`);
}

const selectOne = db.prepare('SELECT value FROM user_settings WHERE user_id = ? AND key = ?');
const upsert = db.prepare(
    'INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value',
);

/** true = activé (valeur par défaut quand rien n'est enregistré). */
export function getSetting(userId: string, key: SettingKey): boolean {
    const row = selectOne.get(userId, key) as { value: number } | undefined;
    return row ? row.value !== 0 : true;
}

export function getSettings(userId: string): Record<SettingKey, boolean> {
    const out = {} as Record<SettingKey, boolean>;
    for (const s of SETTINGS) out[s.id] = getSetting(userId, s.id);
    return out;
}

/** Bascule un paramètre et renvoie sa nouvelle valeur (true = activé). */
export function toggleSetting(userId: string, key: string): boolean {
    assertKey(key);
    const next = !getSetting(userId, key);
    upsert.run(userId, key, next ? 1 : 0);
    return next;
}

/** Faut-il réellement mentionner (ping) ce joueur pour cet événement ? */
export const shouldPing = (userId: string, key: SettingKey): boolean => getSetting(userId, key);