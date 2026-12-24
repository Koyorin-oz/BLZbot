// DESTINATION: niveau/src/components/tempvoice.ts
// Boutons, modals et menus du panneau Temp Voice (chargés automatiquement par loader/command-loader.ts).
import {
    ActionRowBuilder, ButtonInteraction, ModalBuilder, ModalSubmitInteraction, PermissionFlagsBits, TextInputBuilder, TextInputStyle,
    UserSelectMenuBuilder, UserSelectMenuInteraction, VoiceBasedChannel,
} from 'discord.js';
import { COLORS, card, fail, ok, v2, v2Edit } from '../ui/containers';
import { deleteRoom, getRoom, refreshPanel, saveRoomName, transferOwnership } from '../services/tempvoice/service';
import { TV_MODAL_PREFIX, TV_PREFIX, TV_USER_PREFIX, panelCard } from '../services/tempvoice/panel';
import logger = require('../utils/logger');

export const componentPrefixes = [TV_PREFIX, TV_MODAL_PREFIX, TV_USER_PREFIX];

type Incoming = ButtonInteraction | ModalSubmitInteraction | UserSelectMenuInteraction;

function parse(customId: string): { kind: 'button' | 'modal' | 'user'; action: string; channelId: string } {
    const kind = customId.startsWith(TV_MODAL_PREFIX) ? 'modal' : customId.startsWith(TV_USER_PREFIX) ? 'user' : 'button';
    const [, action, channelId] = customId.split(':');
    return { kind, action, channelId };
}

export async function handleComponent(interaction: Incoming): Promise<void> {
    const { kind, action, channelId } = parse(interaction.customId);
    const room = getRoom(channelId);
    const channel = room ? ((await interaction.guild?.channels.fetch(channelId).catch(() => null)) as VoiceBasedChannel | null) : null;
    if (!room || !channel?.isVoiceBased()) { await interaction.reply(fail('Ce salon n’existe plus.') as never); return; }
    const isOwner = interaction.user.id === room.owner_id;
    if (kind === 'button' && interaction.isButton() && action === 'transfer' && !isOwner) {
        if (!channel.members.has(interaction.user.id)) {
            await interaction.reply(fail('Tu dois être dans le salon pour transférer la propriété.') as never);
            return;
        }
        if (channel.members.has(room.owner_id)) {
            await interaction.reply(fail('Le propriétaire est toujours dans le salon vocal.') as never);
            return;
        }
        await interaction.deferUpdate();
        await transferOwnership(channel, interaction.user.id);
        return;
    }
    if (!isOwner && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await interaction.reply(fail('Seul le propriétaire du salon peut utiliser ce panneau.') as never);
        return;
    }
    const guildId = channel.guild.id;

    // ───── Boutons ─────
    if (kind === 'button' && interaction.isButton()) {
        switch (action) {
            case 'rename':
                await interaction.showModal(new ModalBuilder().setCustomId(`${TV_MODAL_PREFIX}rename:${channelId}`).setTitle('Renommer le salon').addComponents(
                    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('name').setLabel('Nouveau nom').setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(100).setValue(channel.name.slice(0, 100)).setRequired(true)),
                ));
                return;
            case 'limit':
                await interaction.showModal(new ModalBuilder().setCustomId(`${TV_MODAL_PREFIX}limit:${channelId}`).setTitle('Limite de membres').addComponents(
                    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId('limit').setLabel('Nombre de places (0 = illimité, max 99)').setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(2).setValue(String(channel.userLimit || 0)).setRequired(true)),
                ));
                return;
            case 'lock': {
                const locked = !!channel.permissionOverwrites.cache.get(guildId)?.deny.has(PermissionFlagsBits.Connect);
                await channel.permissionOverwrites.edit(guildId, { Connect: locked ? true : false });
                await interaction.update(v2Edit(panelCard(channel, room.owner_id)) as never);
                return;
            }
            case 'permit':
            case 'kick':
            case 'transfer': {
                const title = action === 'permit' ? '✅ Autoriser un membre' : action === 'kick' ? '🚪 Exclure un membre' : '👑 Transférer la propriété';
                const help = action === 'permit' ? 'Il pourra rejoindre même si le salon est verrouillé.' : action === 'kick' ? 'Il est déconnecté et ne peut plus rejoindre (utilise « Autoriser » pour annuler).' : 'Le membre choisi doit être dans le salon.';
                await interaction.reply(v2(card({
                    title, description: help, color: COLORS.main,
                    rows: [new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId(`${TV_USER_PREFIX}${action}:${channelId}`).setPlaceholder('Choisis un membre').setMinValues(1).setMaxValues(1))] as never,
                }), { ephemeral: true }) as never);
                return;
            }
            case 'delete':
                await interaction.reply(ok('Salon supprimé.') as never);
                await deleteRoom(channel, `Supprimé par ${interaction.user.tag}`);
                return;
        }
        return;
    }

    // ───── Modals ─────
    if (kind === 'modal' && interaction.isModalSubmit()) {
        await interaction.deferUpdate();
        try {
            if (action === 'rename') {
                const name = interaction.fields.getTextInputValue('name').replace(/[\r\n\t]/g, ' ').trim().slice(0, 100);
                if (name) { await channel.setName(name, 'Temp Voice — renommer'); saveRoomName(guildId, room.owner_id, name); }
            } else if (action === 'limit') {
                const n = Math.max(0, Math.min(99, Number.parseInt(interaction.fields.getTextInputValue('limit'), 10) || 0));
                await channel.setUserLimit(n, 'Temp Voice — limite');
            }
        } catch (e) {
            logger.warn(`[tempvoice] ${action} : ${(e as Error).message}`);
            await interaction.followUp(fail('Discord a refusé la modification (limite de 2 renommages toutes les 10 minutes).') as never).catch(() => null);
        }
        await interaction.editReply(v2Edit(panelCard(channel, room.owner_id)) as never);
        return;
    }

    // ───── Sélection d'un membre ─────
    if (kind === 'user' && interaction.isUserSelectMenu()) {
        const targetId = interaction.values[0];
        const member = await channel.guild.members.fetch(targetId).catch(() => null);
        if (!member || member.user.bot) { await interaction.update(v2Edit(card({ description: '❌ Membre invalide.', color: COLORS.error })) as never); return; }
        let message: string;
        if (action === 'permit') {
            await channel.permissionOverwrites.edit(targetId, { ViewChannel: true, Connect: true });
            message = `✅ <@${targetId}> peut rejoindre ton salon.`;
        } else if (action === 'kick') {
            if (targetId === room.owner_id) { await interaction.update(v2Edit(card({ description: '❌ Tu ne peux pas t’exclure toi-même.', color: COLORS.error })) as never); return; }
            await channel.permissionOverwrites.edit(targetId, { Connect: false });
            if (member.voice.channelId === channelId) await member.voice.disconnect('Exclu du salon temporaire').catch(() => null);
            message = `🚪 <@${targetId}> a été exclu.`;
        } else {
            if (targetId === room.owner_id || member.voice.channelId !== channelId) { await interaction.update(v2Edit(card({ description: '❌ Le membre doit être dans le salon (et ne pas déjà être propriétaire).', color: COLORS.error })) as never); return; }
            await transferOwnership(channel, targetId);
            message = `👑 <@${targetId}> est le nouveau propriétaire.`;
        }
        await interaction.update(v2Edit(card({ description: message, color: COLORS.ok })) as never);
        if (action !== 'transfer') await refreshPanel(channel);
    }
}
