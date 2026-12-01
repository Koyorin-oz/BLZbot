// DESTINATION: scripts/run-deploy-all.ts  (remplace run-deploy-all.js)
/**
 * Déploie les slash niveau + modération en une seule session (un seul login Discord).
 * Usage : tsx scripts/run-deploy-all.ts   (racine du dépôt, même .env que le bot)
 */
import path from 'node:path';
import { Client, GatewayIntentBits } from 'discord.js';
/* eslint-disable @typescript-eslint/no-require-imports */
const { applyGlobalLogPolicy, isCompact, blzLine, blzError } = require('../blz-log');
const { loadBlzbotEnvFiles, applyTestGuildOverride } = require('../blzbot-env');

applyGlobalLogPolicy();
loadBlzbotEnvFiles(path.join(__dirname, '..'));
applyTestGuildOverride();

async function main(): Promise<void> {
    const { deployCommands } = require('../niveau/src/loader/deploy-commands') as typeof import('../niveau/src/loader/deploy-commands');
    const config = require('../modération/src/config.js');
    const { deployModerationSlashCommands } = require('../modération/src/utils/deploy-slash-commands.js');

    blzLine('deploy', 'Slash niveau + modération…');
    const token = process.env.BOT_TOKEN || config.BOT_TOKEN;
    if (!token) { blzError('deploy', 'BOT_TOKEN manquant dans le .env'); process.exit(1); }
    if (!process.env.GUILD_ID) { blzError('deploy', 'GUILD_ID manquant'); process.exit(1); }

    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    await new Promise<void>((resolve, reject) => {
        client.once('clientReady', () => resolve());
        client.once('error', reject);
        void client.login(token);
    });

    const appId = client.application?.id;
    const wantId = String(process.env.CLIENT_ID || '').trim();
    if (wantId && appId && wantId !== appId) {
        blzError('deploy', `BOT_TOKEN pointe vers l'app ${appId}, pas CLIENT_ID=${wantId}. Corrige le .env avant deploy.`);
        process.exit(1);
    }
    blzLine('deploy', `Connecté ${client.user?.tag} · app ${appId || '?'}`);

    try {
        if (!isCompact()) console.log('[deploy-all] 1/2 — modération…');
        await deployModerationSlashCommands(client, config, { compact: isCompact() });
        blzLine('deploy', 'deploy niveau…');
        if (!isCompact()) console.log('[deploy-all] 2/2 — niveau…');
        await deployCommands(client);
    } finally {
        client.destroy();
    }
    blzLine('deploy', 'Terminé — Ctrl+Maj+R dans Discord si le menu / ne se met pas à jour.');
    process.exit(0);
}

main().catch((err) => { blzError('deploy', 'ERREUR — échec', err); process.exit(1); });
