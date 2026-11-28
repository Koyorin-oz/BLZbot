// DESTINATION: niveau/src/events/voiceStateUpdate.ts
// Les gains vocaux sont calculés par le tick (services/activity.ts) : ici on ne gère que Temp Voice.
import { Client, Events, VoiceState } from 'discord.js';
import { handleVoiceStateUpdate } from '../services/tempvoice/service';
import logger = require('../utils/logger');

export const name = Events.VoiceStateUpdate;
export const once = false;

export async function execute(oldState: VoiceState, newState: VoiceState, client: Client): Promise<void> {
    await handleVoiceStateUpdate(client, oldState, newState).catch((e: Error) => logger.error(`[tempvoice] ${e?.stack || e}`));
}
