// DESTINATION: niveau/src/loader/registry.ts
import type {
    AutocompleteInteraction, ChatInputCommandInteraction, MessageComponentInteraction, ModalSubmitInteraction,
    RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';

export type ComponentLike = MessageComponentInteraction | ModalSubmitInteraction;

export interface CommandModule {
    data: { name: string; toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody };
    execute(interaction: ChatInputCommandInteraction): Promise<unknown> | unknown;
    autocomplete?(interaction: AutocompleteInteraction): Promise<unknown> | unknown;
    /** Commande réservée au mode Insider (BLZ_INSIDER_MODE). */
    insiderOnly?: boolean;
    /** Préfixes de customId gérés par handleComponent (boutons / menus / modals). */
    componentPrefixes?: string[];
    handleComponent?(interaction: never): Promise<unknown> | unknown;
}

export const commands = new Map<string, CommandModule>();
export const componentHandlers: Array<{ prefix: string; handler: (i: never) => Promise<unknown> | unknown }> = [];
