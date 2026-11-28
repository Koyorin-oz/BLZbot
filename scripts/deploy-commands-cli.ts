// DESTINATION: scripts/deploy-commands-cli.ts  (remplace deploy-commands-cli.js)
/**
 * Déploie les slash commands du bot niveau (sans lancer l'orchestrateur).
 * Usage : npm run deploy:commands   — prérequis : .env racine avec BOT_TOKEN et GUILD_ID.
 */
import path from 'node:path';
import { Client, GatewayIntentBits } from 'discord.js';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { loadBlzbotEnvFiles, applyTestGuildOverride, getSlashDeployGuildIds } = require('../blzbot-env');

loadBlzbotEnvFiles(path.join(__dirname, '..'));
applyTestGuildOverride();

async function main(): Promise<void> {
    const { deployCommands } = require('../niveau/src/loader/deploy-commands') as typeof import('../niveau/src/loader/deploy-commands');
    const token = process.env.BOT_TOKEN;
    if (!token) { console.error('❌ BOT_TOKEN manquant — ajoute-le dans le .env à la racine du dépôt.'); process.exit(1); }
    if (!process.env.GUILD_ID) { console.error('❌ GUILD_ID manquant dans le .env à la racine.'); process.exit(1); }

    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    await new Promise<void>((resolve, reject) => {
        client.once('clientReady', () => resolve());
        client.once('error', reject);
        void client.login(token);
    });

    console.log(`✅ Connecté : ${client.user?.tag}\n`);
    console.log(`[niveau] Guildes nettoyées : ${(getSlashDeployGuildIds() as string[]).join(', ') || '(aucune — vérifie GUILD_ID)'}\n`);
    try {
        await deployCommands(client);
    } finally {
        client.destroy();
    }
}

main().catch((err) => { console.error(err); process.exit(1); });
