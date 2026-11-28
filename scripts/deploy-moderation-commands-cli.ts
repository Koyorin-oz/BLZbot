// DESTINATION: scripts/deploy-moderation-commands-cli.ts  (remplace deploy-moderation-commands-cli.js)
/** Déploie les slash commands du bot modération. Usage : npm run deploy:commands:moderation */
import path from 'node:path';
import dotenv from 'dotenv';
import { Client, GatewayIntentBits } from 'discord.js';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { resolveDotenvPath, PEBBLE_HOST_ENV_PATH, applyTestGuildOverride } = require('../blzbot-env');

dotenv.config({ path: resolveDotenvPath(path.join(__dirname, '..', '.env'), PEBBLE_HOST_ENV_PATH, path.join(process.cwd(), '.env')), quiet: true });
dotenv.config({ path: path.join(__dirname, '..', 'modération', '.env'), quiet: true, override: true });
applyTestGuildOverride();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../modération/src/config.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { deployModerationSlashCommands } = require('../modération/src/utils/deploy-slash-commands.js');

async function main(): Promise<void> {
    if (!config.BOT_TOKEN) { console.error('❌ BOT_TOKEN manquant (racine .env ou modération/.env).'); process.exit(1); }
    if (!config.GUILD_ID) { console.error('❌ GUILD_ID manquant.'); process.exit(1); }

    const client = new Client({ intents: [GatewayIntentBits.Guilds] });
    await new Promise<void>((resolve, reject) => {
        client.once('clientReady', () => resolve());
        client.once('error', reject);
        void client.login(config.BOT_TOKEN);
    });
    console.log(`✅ Connecté : ${client.user?.tag}`);
    try {
        await deployModerationSlashCommands(client, config, { compact: false });
    } finally {
        client.destroy();
    }
}

main().catch((err) => { console.error(err); process.exit(1); });
