import {
    ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, ContainerBuilder, MessageFlags,
    SectionBuilder, SlashCommandBuilder, TextDisplayBuilder,
} from 'discord.js';
import { SETTINGS, getSettings, toggleSetting } from '../../services/settings';
import { getUser } from '../../services/users';
import { fail } from '../../ui/containers';

const PREFIX = 'set:';

export const data = new SlashCommandBuilder()
    .setName('parametres')
    .setDescription('Configurez vos préférences de notifications.');

/** Message complet : titre + une section « texte + bouton » par paramètre (ACTIVÉ / DÉSACTIVÉ). */
function view(userId: string) {
    const state = getSettings(userId);
    const container = new ContainerBuilder().addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            '# ⚙️ Paramètres\nConfigurez ici vos préférences de notifications. Si vous désactivez une option, le bot ne vous mentionnera plus pour cet événement (ou n\'enverra plus de DM le cas échéant).',
        ),
    );
    for (const setting of SETTINGS) {
        const enabled = state[setting.id];
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${setting.label} - ${enabled ? '✅ ACTIVÉ' : '❌ DÉSACTIVÉ'}\n${setting.description}`))
                .setButtonAccessory(
                    new ButtonBuilder()
                        .setCustomId(`${PREFIX}${setting.id}:${userId}`)
                        .setLabel(enabled ? 'Désactiver' : 'Activer')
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
    await interaction.update(view(ownerId) as never);
}