import {
    ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, ContainerBuilder, MessageFlags,
    SectionBuilder, SlashCommandBuilder, TextDisplayBuilder,
} from 'discord.js';
import { SETTINGS, getSettings, toggleSetting } from '../../services/settings';
import { getUser } from '../../services/users';
import { syncUserRankRoles } from '../../services/roles';
import { fail } from '../../ui/containers';

const PREFIX = 'set:';

export const data = new SlashCommandBuilder()
    .setName('parametres')
    .setDescription('Configurez vos préférences.');

/** Message complet : titre + une section « texte + bouton » par paramètre (ACTIVÉ / DÉSACTIVÉ). */
function view(userId: string) {
    const state = getSettings(userId);
    const container = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            '# ⚙️ Paramètres\nConfigurez vos préférences de notifications et l’affichage de votre rôle de rang.',
        ),
    );
    for (const setting of SETTINGS) {
        const enabled = state[setting.id];
        const status = setting.id === 'show_rank_role' ? (enabled ? 'AFFICHÉ' : 'CACHÉ') : (enabled ? '✅ ACTIVÉ' : '❌ DÉSACTIVÉ');
        const action = setting.id === 'show_rank_role' ? (enabled ? 'Cacher' : 'Afficher') : (enabled ? 'Désactiver' : 'Activer');
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${setting.label} - ${status}\n${setting.description}`))
                .setButtonAccessory(
                    new ButtonBuilder()
                        .setCustomId(`${PREFIX}${setting.id}:${userId}`)
                        .setLabel(action)
                        .setStyle(enabled ? ButtonStyle.Success : ButtonStyle.Danger),
                ),
        );
    }
    return { components: [container], flags: MessageFlags.IsComponentsV2 as const };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    getUser(interaction.user.id, interaction.user.username);
    await interaction.reply({ ...view(interaction.user.id), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral } as never);
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    const [, key, ownerId] = interaction.customId.split(':');
    if (interaction.user.id !== ownerId) {
        await interaction.reply(fail('Ces paramètres ne sont pas les vôtres.') as never);
        return;
    }
    toggleSetting(ownerId, key);
    if (key === 'show_rank_role') {
        await interaction.deferUpdate();
        await syncUserRankRoles(interaction.client, ownerId);
        await interaction.editReply(view(ownerId) as never);
        return;
    }
    await interaction.update(view(ownerId) as never);
}