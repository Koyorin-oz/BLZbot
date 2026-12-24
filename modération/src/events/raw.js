'use strict';

const { Events, MessageComponentInteraction } = require('discord.js');

module.exports = {
    name: Events.Raw,
    once: false,

    execute(packet, _shardId, { client }) {
        if (packet?.t !== 'INTERACTION_CREATE') return;
        const data = packet.d;
        if (data?.type !== 3 || data.data?.component_type !== 26) return;

        try {
            client.emit('interactionCreate', new MessageComponentInteraction(client, data));
        } catch (error) {
            console.error('[Tickets] Menu overflow illisible:', error.message || error);
        }
    },
};
