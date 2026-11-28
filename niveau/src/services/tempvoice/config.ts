// DESTINATION: niveau/src/services/tempvoice/config.ts
/** Mêmes variables d'environnement que l'ancien système (ton .env existant reste valable). */
export const DEFAULT_LOBBY_CHANNEL_ID = '1524760611765096498';
export const DEFAULT_VOICE_CATEGORY_ID = '1388968406664871986';
const SNOWFLAKE = /^\d{17,22}$/;

export interface TempVoiceConfig {
    enabled: boolean;
    lobbyChannelId: string;
    categoryId: string;
    lobbyName: string;
}

export function getTempVoiceConfig(): TempVoiceConfig {
    const lobby = String(process.env.PRIVATE_ROOM_LOBBY_CHANNEL_ID || '').trim();
    const category = String(process.env.PRIVATE_ROOM_CATEGORY_ID || '').trim();
    return {
        enabled: process.env.PRIVATE_ROOM_ENABLED !== '0',
        lobbyChannelId: SNOWFLAKE.test(lobby) ? lobby : DEFAULT_LOBBY_CHANNEL_ID,
        categoryId: SNOWFLAKE.test(category) ? category : DEFAULT_VOICE_CATEGORY_ID,
        lobbyName: process.env.PRIVATE_ROOM_LOBBY_NAME?.trim() || '➕ ・ Crée ton vocal !',
    };
}
