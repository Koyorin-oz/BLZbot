// DESTINATION: niveau/src/services/tempvoice/panel.ts
import { ButtonBuilder, ButtonStyle, PermissionFlagsBits, VoiceBasedChannel } from 'discord.js';
import { COLORS, card, row } from '../../ui/containers';

export const TV_PREFIX = 'tv:';        // boutons
export const TV_MODAL_PREFIX = 'tvm:'; // modals
export const TV_USER_PREFIX = 'tvu:';  // menus de sélection d'utilisateur

export function isLocked(channel: VoiceBasedChannel): boolean {
    const everyone = channel.permissionOverwrites.cache.get(channel.guild.id);
    return !!everyone?.deny.has(PermissionFlagsBits.Connect);
}

/** Panneau unique du salon : état + 7 boutons (remplace /panel-voc, /voc-panel et /setup-lobby). */
export function panelCard(channel: VoiceBasedChannel, ownerId: string) {
    const locked = isLocked(channel);
    const humans = [...channel.members.values()].filter((m) => !m.user.bot).length;
    const id = (a: string): string => `${TV_PREFIX}${a}:${channel.id}`;
    return card({
        title: '🎙️ Ton salon vocal',
        description: `Propriétaire : <@${ownerId}>`,
        color: locked ? COLORS.error : COLORS.main,
        fields: [{
            name: 'État',
            value: `${locked ? '🔒 Verrouillé' : '🔓 Ouvert à tous'} · 👥 ${humans}${channel.userLimit ? `/${channel.userLimit}` : ''} · 🏷️ ${channel.name}`,
        }],
        rows: [
            row(
                new ButtonBuilder().setCustomId(id('rename')).setLabel('Renommer').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(id('limit')).setLabel('Limite').setEmoji('👥').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(id('lock')).setLabel(locked ? 'Déverrouiller' : 'Verrouiller').setEmoji(locked ? '🔓' : '🔒').setStyle(locked ? ButtonStyle.Success : ButtonStyle.Primary),
            ),
            row(
                new ButtonBuilder().setCustomId(id('permit')).setLabel('Autoriser').setEmoji('✅').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(id('kick')).setLabel('Exclure').setEmoji('🚪').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(id('transfer')).setLabel('Transférer').setEmoji('👑').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId(id('delete')).setLabel('Supprimer').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
            ),
        ] as never,
        footer: 'Seul le propriétaire peut utiliser ce panneau. Si il quitte, le salon passe au membre suivant.',
    });
}
