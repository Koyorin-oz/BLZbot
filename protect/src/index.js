'use strict';

const path = require('node:path');
const fs = require('node:fs');

const envCandidates = [
  path.join(__dirname, '..', '.env'),
  '/home/container/.env',
  path.join(__dirname, '..', '..', '.env'),
  path.join(process.cwd(), '.env'),
];

for (const envPath of envCandidates) {
  if (envPath && fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath, quiet: true });
    console.log(`[protect] .env chargé : ${envPath}`);
    break;
  }
}

const { createBot } = require('./bot');

const botToken =
  String(process.env.ANTI_RAID_BOT_TOKEN || process.env.PROTECT_BOT_TOKEN || process.env.BOT_TOKEN || '').trim();

if (!botToken) {
  console.error('Variable manquante : ANTI_RAID_BOT_TOKEN, PROTECT_BOT_TOKEN ou BOT_TOKEN.');
  process.exit(1);
}

const { client } = createBot();

client.login(botToken).catch((error) => {
  console.error('[protect] Connexion Discord impossible :', error);
  process.exit(1);
});

const shutdown = () => {
  client.destroy();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
