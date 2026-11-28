// DESTINATION: niveau/src/events/interactionCreate.ts
import { Events, Interaction } from 'discord.js';
import { componentHandlers, commands } from '../loader/registry';
import { fail } from '../ui/containers';
import logger = require('../utils/logger');

export const name = Events.InteractionCreate;
export const once = false;

async function safeReply(interaction: Interaction, message: string): Promise<void> {
    try {
        if (!interaction.isRepliable()) return;
        const payload = fail(message) as never;
        if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
        else await interaction.reply(payload);
    } catch (e) {
        logger.error(`[interaction] réponse d'erreur impossible : ${(e as Error).message}`);
    }
}

async function handleCommandError(interaction: Interaction, error: unknown): Promise<void> {
    const code = (error as { code?: number })?.code;
    if (code === 10062 || code === 40060) return; // interaction expirée / déjà acquittée
    const errorId = `err-${Date.now().toString(36)}`;
    logger.error(`[${errorId}] ${(error as Error)?.stack || error}`);
    await safeReply(interaction, `Oups ! Une erreur est survenue. Si le problème persiste, préviens un admin (ID : \`${errorId}\`).`);
}

export async function execute(interaction: Interaction): Promise<void> {
    try {
        if (interaction.isAutocomplete()) {
            await commands.get(interaction.commandName)?.autocomplete?.(interaction);
            return;
        }

        if (interaction.isChatInputCommand()) {
            const command = commands.get(interaction.commandName);
            if (!command) return; // commande d'un autre bot (modération…)
            try {
                await command.execute(interaction);
            } catch (error) {
                await handleCommandError(interaction, error);
            }
            return;
        }

        if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
            const id = interaction.customId;
            const entry = componentHandlers.find((h) => id.startsWith(h.prefix));
            if (entry) {
                try {
                    await (entry.handler as (i: Interaction) => Promise<unknown>)(interaction);
                } catch (error) {
                    await handleCommandError(interaction, error);
                }
            }
        }
    } catch (error) {
        logger.error(`[interaction] ${(error as Error).stack || error}`);
        await safeReply(interaction, 'Une erreur est survenue.');
    }
}
