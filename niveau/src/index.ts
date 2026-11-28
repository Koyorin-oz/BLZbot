// DESTINATION: niveau/src/index.ts  (remplace index.js)
import './bootstrap/load-env';

import fs from 'node:fs';
import path from 'node:path';
import { Client, GatewayIntentBits, Partials } from 'discord.js';
import { onClientReady } from './bootstrap/client-ready';
import { env } from './config/env';
import { deployCommands } from './loader/deploy-commands';
import { loadCommands } from './loader/command-loader';
import { installInsiderInteractionGate } from './utils/insider-access';
// Importer la base crée le schéma au démarrage.
import './database/database';
import logger = require('./utils/logger');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessageReactions,
    ],
    partials: [Partials.Message, Partials.Reaction, Partials.Channel],
});

installInsiderInteractionGate(client);

const commandCount = loadCommands();

// Events : tout fichier .ts/.js de ./events
const eventsDir = path.join(__dirname, 'events');
for (const file of fs.readdirSync(eventsDir).filter((f) => /\.(ts|js)$/.test(f) && !f.endsWith('.d.ts'))) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const event = require(path.join(eventsDir, file)) as { name: string; once?: boolean; execute: (...a: unknown[]) => unknown };
    const run = (...args: unknown[]) => Promise.resolve(event.execute(...args, client)).catch((e: Error) => logger.error(`[event ${event.name}] ${e?.stack || e}`));
    if (event.once) client.once(event.name, run);
    else client.on(event.name, run);
}

client.once('clientReady', async () => {
    console.log(`[niveau] ${client.user?.tag} — ${commandCount} cmd`);
    onClientReady(client);

    // L'orchestrateur positionne BLZ_SKIP_CHILD_SLASH_DEPLOY=1 et lance lui-même scripts/run-deploy-all.ts.
    const skipChild = ['1', 'true', 'yes'].includes(String(process.env.BLZ_SKIP_CHILD_SLASH_DEPLOY || '').toLowerCase());
    if (skipChild) return;
    if (env.skipDeployOnStart) {
        logger.warn('[niveau] SKIP_SLASH_DEPLOY_ON_START actif : aucune commande slash enregistrée.');
        return;
    }
    try {
        await deployCommands(client);
    } catch (e) {
        logger.error(`[niveau] Déploiement slash : ${(e as Error).message}`);
    }
});

void client.login(env.token ?? undefined);

export { client };
