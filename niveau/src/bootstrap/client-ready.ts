// DESTINATION: niveau/src/bootstrap/client-ready.ts  (remplace client-ready.js)
import type { Client } from 'discord.js';
import { initNotifications } from '../services/notify';
import { initQuests } from '../services/quests/service';
import { startVoiceLoop } from '../services/activity';
import { initNoel } from '../services/noel/service';
import { syncOnStartup } from '../services/tempvoice/service';
import { syncVipRoles } from '../services/vip-role';
import { syncRankRolesOnStartup } from '../services/roles';
import logger = require('../utils/logger');

export function onClientReady(client: Client): void {
    logger.info(`Connecté en tant que ${client.user?.tag} !`);

    initQuests();
    initNotifications(client);
    initNoel(client);
    startVoiceLoop(client);

    syncRankRolesOnStartup(client).catch((e: Error) => logger.warn(`[roles] synchronisation au démarrage impossible : ${e.message}`));

    // Temp Voice : crée / répare le lobby, nettoie les salons vides au démarrage.
    syncOnStartup(client).catch((e: Error) => logger.warn(`[tempvoice] ${e.message}`));
    // Rôles VIP des boosters : rattrape les boosts terminés / départs survenus pendant l'arrêt du bot.
    syncVipRoles(client).catch((e: Error) => logger.warn(`[vip-role] ${e.message}`));
}