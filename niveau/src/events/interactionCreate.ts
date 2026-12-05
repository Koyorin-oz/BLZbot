// DESTINATION: niveau/src/events/interactionCreate.ts
import { Events, Interaction } from 'discord.js';
import { componentHandlers, commands } from '../loader/registry';
import { fail } from '../ui/containers';
import logger = require('../utils/logger');
import type { ErrorReportContext } from '../services/error-reports';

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

function errorContext(interaction: Interaction): ErrorReportContext {
    const channel = interaction.channel;
    const channelName = channel && 'name' in channel ? String(channel.name) : null;
    let commandName: string | null = null;
    if (interaction.isChatInputCommand()) commandName = `/${interaction.commandName}`;
    else if (interaction.isMessageComponent() || interaction.isModalSubmit()) commandName = `Composant ${interaction.customId}`;

    return {
        userId: interaction.user.id,
        username: interaction.user.username,
        guildId: interaction.guildId,
        guildName: interaction.guild?.name ?? null,
        channelId: interaction.channelId,
        channelName,
        commandName,
        source: 'interaction',
    };
}

function reportInteractionError(interaction: Interaction, error: unknown): string | null {
    try {
        return logger.report(error, errorContext(interaction)).id;
    } catch (reportError) {
        logger.error('[interaction] impossible de conserver le rapport complet; erreur initiale :', error, 'erreur de stockage :', reportError);
        return null;
    }
}

function discordHttpStatus(error: unknown): number | null {
    if (!error || typeof error !== 'object') return null;
    const value = error as { name?: unknown; status?: unknown };
    if (value.name !== 'HTTPError') return null;
    const status = value.status;
    return typeof status === 'number' ? status : null;
}

async function handleCommandError(interaction: Interaction, error: unknown): Promise<void> {
    const code = (error as { code?: number })?.code;
    if (code === 10062 || code === 40060) return; // interaction expirée / déjà acquittée
    const errorId = reportInteractionError(interaction, error);
    const status = discordHttpStatus(error);
    if (status !== null && status >= 500 && status < 600) {
        logger.warn(`[interaction] Discord HTTP ${status}; nouvelle réponse impossible pendant l’indisponibilité${errorId ? ` (rapport ${errorId})` : ''}.`);
        return;
    }
    const message = errorId
        ? `Oups ! Une erreur est survenue. Si le problème persiste, préviens un admin (ID : \`${errorId}\`).`
        : 'Oups ! Une erreur est survenue, mais son rapport n’a pas pu être enregistré. Préviens un admin.';
    await safeReply(interaction, message);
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
        const errorId = reportInteractionError(interaction, error);
        await safeReply(interaction, errorId
            ? `Une erreur est survenue (ID : \`${errorId}\`).`
            : 'Une erreur est survenue et son rapport n’a pas pu être enregistré. Préviens un admin.');
    }
}
