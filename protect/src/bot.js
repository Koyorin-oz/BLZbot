'use strict';

const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
} = require('discord.js');
const { openRaidDb } = require('./antiraid/raidDb');
const AntiRaidManager = require('./antiraid/manager');
const antiraidSlash = require('./antiraid/slashCommand');

function buildSlashCommands() {
  return [antiraidSlash.data.toJSON()];
}

function createBot() {
  const raidDb = openRaidDb();
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel, Partials.User, Partials.Message],
  });
  const antiRaidManager = new AntiRaidManager(client, raidDb);

  client.once(Events.ClientReady, async (readyClient) => {
    try {
      await readyClient.application.commands.set(buildSlashCommands());
      console.log(`[protect] Connecté : ${readyClient.user.tag}`);
      console.log('[protect] Commande enregistrée : /antiraid');
    } catch (error) {
      console.error('[protect] Échec enregistrement des commandes :', error);
    }
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.user.bot) return;
    try {
      await antiRaidManager.trackJoin(member);
    } catch (error) {
      console.error('[GuildMemberAdd] Anti-raid trackJoin :', error.message || error);
    }
  });

  client.on(Events.MessageCreate, async (message) => {
    try {
      await antiRaidManager.trackMessage(message);
    } catch (error) {
      console.error('[MessageCreate] Anti-raid trackMessage :', error.message || error);
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'antiraid') {
        await antiraidSlash.execute(interaction, { antiRaidManager });
      }
    } catch (error) {
      console.error('[InteractionCreate]', error);
      const payload = { content: `Erreur : ${error.message || error}`, ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(payload).catch(() => {});
      } else {
        await interaction.reply(payload).catch(() => {});
      }
    }
  });

  return { client };
}

module.exports = { createBot, buildSlashCommands };
