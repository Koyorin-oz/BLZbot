'use strict';

const { MessageFlags } = require('discord.js');
const { tierLabel } = require('./ticket-access');

function userName(user) {
    return user?.username || user?.user?.username || user?.displayName || 'Utilisateur';
}

function timestampSeconds(createdAt) {
    const date = createdAt instanceof Date ? createdAt : new Date(createdAt || Date.now());
    const timestamp = date.getTime();
    return Number.isFinite(timestamp) ? Math.floor(timestamp / 1000) : Math.floor(Date.now() / 1000);
}

function ticketReason({ openedBy, owner, createdAt }) {
    const timestamp = timestampSeconds(createdAt);
    const opener = userName(openedBy);
    const subject = openedBy.id === owner.id
        ? `${opener} (${openedBy.id})`
        : `${opener} pour ${userName(owner)} (${owner.id})`;
    return `Ticket ouvert par ${subject} le <t:${timestamp}:D> (<t:${timestamp}:R>)`;
}

function buildTicketTopic({ ticketId, openedBy, owner, createdAt }) {
    return `${ticketReason({ openedBy, owner, createdAt })} - TICKET_ID:${ticketId}`;
}

function textDisplay(content) {
    return { type: 10, content };
}

function menuAction(customId, label, options = {}) {
    return {
        type: 26,
        style: options.danger ? 2 : 1,
        custom_id: customId,
        label,
        ...(options.emoji ? { emoji: options.emoji } : {}),
    };
}

function overflowMenu(actions) {
    return {
        type: 25,
        groups: [{
            label: 'Gestion du ticket',
            components: actions,
        }],
    };
}

function ticketManagementActions(staffControls, closeAction) {
    const components = [];
    if (staffControls) {
        components.push(
            menuAction('ticket_add', 'Ajouter'),
            menuAction('ticket_remove', 'Retirer'),
            menuAction('ticket_private', 'Ouvrir un fil staff'),
        );
    }
    if (closeAction) {
        components.push(menuAction('ticket_close', 'Fermer le ticket', { danger: true }));
    }
    return components;
}

function accentColor(color) {
    if (typeof color === 'number' && Number.isFinite(color)) return color;
    const hex = String(color || '').replace(/^#/, '');
    return /^[\da-f]{6}$/i.test(hex) ? Number.parseInt(hex, 16) : 0x5865f2;
}

function buildTicketClosedMessage({ closedById, ownerId, color }) {
    return {
        components: [{
            toJSON: () => ({
                type: 17,
                accent_color: accentColor(color),
                components: [{
                    type: 9,
                    components: [textDisplay(
                        `## Ticket fermé\nCe ticket a été fermé par <@${closedById}>.\n` +
                        `L'utilisateur <@${ownerId}> ne peut plus voir ce salon.`,
                    )],
                    accessory: overflowMenu([
                        menuAction('ticket_transcript', 'Transcript'),
                        menuAction('ticket_delete', 'Supprimer', {
                            danger: true,
                            emoji: { id: '1585132653118496768', name: 'colored_trashcan' },
                        }),
                        menuAction('ticket_delete_transcript', 'Supprimer + transcript', {
                            danger: true,
                            emoji: { id: '1585132653118496768', name: 'colored_trashcan' },
                        }),
                    ]),
                }],
            }),
        }],
        flags: MessageFlags.IsComponentsV2,
    };
}

function buildTicketWelcome({
    ticketId,
    tier,
    openedBy,
    owner,
    createdAt,
    staffRoleIds = [],
    body,
    staffControls = true,
    closeAction = true,
    color,
}) {
    const reason = ticketReason({ openedBy, owner, createdAt });
    const welcome = body || (
        openedBy.id === owner.id
            ? `Bienvenue <@${owner.id}> sur ton ticket.\nExplique ta demande dans ce salon.`
            : `Bonjour <@${owner.id}>, <@${openedBy.id}> a ouvert un ticket ${tierLabel(tier)} pour toi.\nExplique ta demande dans ce salon.`
    );
    const heading = `# Ticket ${tierLabel(tier)} #${ticketId}\n${reason}\n\n${welcome}`;
    const hasOverflowMenu = staffControls || closeAction;
    const children = [hasOverflowMenu
        ? {
            type: 9,
            components: [textDisplay(heading)],
            accessory: overflowMenu(ticketManagementActions(staffControls, closeAction)),
        }
        : textDisplay(heading)];

    if (staffRoleIds.length) {
        children.push({ type: 14, divider: true, spacing: 1 });
        children.push(textDisplay(staffRoleIds.map((id) => `<@&${id}>`).join(' ')));
    }

    const component = {
        type: 17,
        accent_color: accentColor(color),
        components: children,
    };
    return {
        components: [{ toJSON: () => component }],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: {
            parse: [],
            users: [...new Set([openedBy.id, owner.id])],
            roles: [...new Set(staffRoleIds)],
        },
    };
}

module.exports = {
    buildTicketTopic,
    buildTicketClosedMessage,
    buildTicketWelcome,
    ticketReason,
};
