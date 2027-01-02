'use strict';

const path = require('node:path');
const fs = require('node:fs');

const candidates = [
  path.join(__dirname, '..', '.env'),
  '/home/container/.env',
  path.join(__dirname, '..', '..', '.env'),
  path.join(process.cwd(), '.env'),
];

for (const envPath of candidates) {
  if (envPath && fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath, quiet: true });
    break;
  }
}

const { REST, Routes } = require('discord.js');
const { buildSlashCommands } = require('../src/bot');

const token = String(
  process.env.ANTI_RAID_BOT_TOKEN ||
  process.env.PROTECT_BOT_TOKEN ||
  process.env.BOT_TOKEN ||
  '',
).trim();
const clientId = String(
  process.env.ANTI_RAID_CLIENT_ID ||
  process.env.PROTECT_CLIENT_ID ||
  process.env.DISCORD_CLIENT_ID ||
  '',
).trim();

if (!token || !clientId) {
  console.error(
    'Variables manquantes : ANTI_RAID_BOT_TOKEN/PROTECT_BOT_TOKEN/BOT_TOKEN et ANTI_RAID_CLIENT_ID/PROTECT_CLIENT_ID/DISCORD_CLIENT_ID.',
  );
  process.exit(1);
}

async function main() {
  const rest = new REST({ version: '10' }).setToken(token);
  await rest.put(Routes.applicationCommands(clientId), { body: buildSlashCommands() });
  console.log('Commandes globales enregistrées : /antiraid');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
