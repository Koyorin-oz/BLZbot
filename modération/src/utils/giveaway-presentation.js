'use strict';

const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MessageFlags,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    ThumbnailBuilder,
} = require('discord.js');

const ACCENT_COLOR = 0x5865f2;

const MAX_MEMBERS_PER_PAGE = 10;

function text(content) {
    return new TextDisplayBuilder().setContent(content);
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function giveawayDetails(giveaway) {
    const host = giveaway.host_type === 'server' ? 'Le serveur' : `<@${giveaway.host_id}>`;
    const details = [`**Lancé par :** ${host}`];
    if (giveaway.role_id) details.push(`**Rôle requis :** <@&${giveaway.role_id}>`);
    details.push(`**Nombre de gagnants :** ${giveaway.winner_count}`);
    return details.join('\n');
}

function giveawayHeading(giveaway) {
    const endTimestamp = Math.floor(giveaway.ends_at / 1000);
    return `## ${giveaway.reward}\nFin <t:${endTimestamp}:R> (<t:${endTimestamp}:f>)`;
}

function giveawayActionRow(giveaway, entryCount, disabled = false) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`giveaway_join:${giveaway.id}`)
            .setLabel('Participer')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(`giveaway_entries:${giveaway.id}`)
            .setLabel(`Entrées (${entryCount})`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
    );
}

function buildGiveawayMessage(giveaway, entryCount, options = {}) {
    const container = new ContainerBuilder().setAccentColor(options.ended ? 0x747f8d : ACCENT_COLOR);
    if (options.imageUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(text(giveawayHeading(giveaway)))
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(options.imageUrl)),
        );
    } else {
        container.addTextDisplayComponents(text(giveawayHeading(giveaway)));
    }
    container.addSeparatorComponents(separator())
        .addTextDisplayComponents(text(giveawayDetails(giveaway)))
        .addActionRowComponents(giveawayActionRow(giveaway, entryCount, options.ended));

    if (options.resultUrl) {
        container.addTextDisplayComponents(text(`-# **[Voir le résultat](${options.resultUrl})**`));
    }

    return {
        components: [container],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

function participantLine(entry, index) {
    const joinedAt = Math.floor(entry.joined_at / 1000);
    const username = await client.users.fetch(entry.user_id).then((user) => user.username).catch(() => null);
    return `**${username}** \`${entry.user_id}\` - Participé depuis le <t:${joinedAt}:f> (<t:${joinedAt}:R>)`;
}

function buildEntriesMessage(giveaway, entries, page, viewerId) {
    const rankedEntries = entries.map((entry, index) => ({ ...entry, rank: index + 1 }));
    const ownEntry = rankedEntries.find((entry) => entry.user_id === viewerId);
    const otherEntries = rankedEntries.filter((entry) => entry.user_id !== viewerId);
    const totalPages = Math.max(1, Math.ceil(otherEntries.length / MAX_MEMBERS_PER_PAGE));
    const safePage = Number.isInteger(page) ? page : 0;
    const currentPage = Math.min(Math.max(0, safePage), totalPages - 1);
    const pageEntries = otherEntries.slice(currentPage * MAX_MEMBERS_PER_PAGE, currentPage * MAX_MEMBERS_PER_PAGE + MAX_MEMBERS_PER_PAGE);
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT_COLOR)
        .addTextDisplayComponents(text(
            `**Récompense :** ${giveaway.reward}\n${giveawayDetails(giveaway)}`,
        ))
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(text(
            pageEntries.length
                ? pageEntries.map((entry) => participantLine(entry, entry.rank - 1)).join('\n')
                : ownEntry ? 'Tu es le seul participant.' : 'Aucune participation.',
        ));

    if (totalPages > 1) {
        container.addSeparatorComponents(separator())
            .addTextDisplayComponents(text(`Page ${currentPage + 1} / ${totalPages}`))
            .addActionRowComponents(new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`giveaway_page:${giveaway.id}:${currentPage - 1}`)
                    .setLabel('◀')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(currentPage === 0),
                new ButtonBuilder()
                    .setCustomId(`giveaway_page:${giveaway.id}:${currentPage + 1}`)
                    .setLabel('▶')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(currentPage >= totalPages - 1),
            ));
    }

    if (ownEntry) {
        container.addSeparatorComponents(separator())
            .addTextDisplayComponents(text(participantLine(ownEntry, ownEntry.rank - 1)));
    }

    return {
        components: [container],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

function buildLeaveConfirmation(giveawayId, secondsLeft, readyAt) {
    const yesButton = new ButtonBuilder()
        .setCustomId(`giveaway_leave_confirm:${giveawayId}:${readyAt}`)
        .setLabel(secondsLeft > 0 ? `Oui (${secondsLeft})` : 'Oui')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(secondsLeft > 0);
    const cancelButton = new ButtonBuilder()
        .setCustomId(`giveaway_leave_cancel:${giveawayId}:${readyAt}`)
        .setLabel('Annuler')
        .setStyle(ButtonStyle.Secondary);
    const container = new ContainerBuilder()
        .setAccentColor(0xed4245)
        .addTextDisplayComponents(text('## Êtes-vous sûrs de ne plus vouloir participer ?'))
        .addActionRowComponents(new ActionRowBuilder().addComponents(yesButton, cancelButton));
    return {
        components: [container],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

function buildEphemeralNotice(content) {
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT_COLOR)
        .addTextDisplayComponents(text(content));
    return {
        components: [container],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
    };
}

function buildResultAnnouncement(giveaway, winnerIds) {
    const winnerText = winnerIds.length
        ? winnerIds.map((id) => `<@${id}>`).join(', ')
        : 'Personne n’a participé.';
    return {
        content: `🎉 **Giveaway terminé : ${giveaway.reward}**\nGagnant${winnerIds.length > 1 ? 's' : ''} : ${winnerText}`,
        allowedMentions: { parse: [], users: winnerIds },
    };
}

module.exports = {
    buildEntriesMessage,
    buildEphemeralNotice,
    buildGiveawayMessage,
    buildLeaveConfirmation,
    buildResultAnnouncement,
    giveawayDetails,
};
