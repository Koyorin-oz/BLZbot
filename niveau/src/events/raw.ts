// DESTINATION: niveau/src/events/raw.ts
/**
 * Pont pour le menu ⋯ (Overflow Menu) : quand l'utilisateur choisit une option, Discord envoie une interaction
 * « component_type 26 » que discord.js 14.x ignore (« unknown type »). On la reconstruit à partir du paquet brut
 * et on la réémet comme un `interactionCreate` normal : elle passe donc par le même routeur (et le même filtre Insider).
 * À supprimer le jour où discord.js gèrera nativement ce composant.
 */
import { Client, Events, MessageComponentInteraction } from 'discord.js';
import logger = require('../utils/logger');

export const name = Events.Raw;
export const once = false;

const MENU_ACTION_ITEM = 26;
const INTERACTION_TYPE_COMPONENT = 3;

interface Packet { t?: string; d?: { type?: number; data?: { component_type?: number } } }

export function execute(packet: Packet, _shardId: number, client: Client): void {
    if (packet.t !== 'INTERACTION_CREATE') return;
    const d = packet.d;
    if (d?.type !== INTERACTION_TYPE_COMPONENT || d.data?.component_type !== MENU_ACTION_ITEM) return;
    try {
        const Ctor = MessageComponentInteraction as unknown as new (c: Client, data: unknown) => MessageComponentInteraction;
        (client as unknown as { emit(event: string, ...args: unknown[]): boolean }).emit(Events.InteractionCreate, new Ctor(client, d));
    } catch (e) {
        logger.error(`[raw] interaction du menu ⋯ illisible : ${(e as Error).stack || e}`);
    }
}