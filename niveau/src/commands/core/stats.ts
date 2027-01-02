import {
    ChatInputCommandInteraction, MessageComponentInteraction, PermissionFlagsBits, SlashCommandBuilder,
} from 'discord.js';
import {
    ChannelStats, globalStats, messageChannelStats, STATS_PERIODS, StatsView, userStats, voiceChannelStats,
} from '../../services/stats';
import {
    actionRow, container, overflowMenu, rawEdit, rawMessage, section, separator, textDisplay,
} from '../../ui/raw';
import type { Raw } from '../../ui/raw';

const PREFIX = 'stats:';
const DEFAULT_PERIOD = '48h';
const VIEWS: Array<{ value: StatsView; label: string }> = [
    { value: 'global', label: 'Global' },
    { value: 'salons', label: 'Salons textuels' },
    { value: 'vocaux', label: 'Salons vocaux' },
    { value: 'utilisateurs', label: 'Utilisateurs' },
];

export const data = new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Consulter les statistiques d’activité du serveur.')
    .addSubcommand((s) => s.setName('global').setDescription('Vue d’ensemble des activités.'))
    .addSubcommand((s) => s.setName('salons').setDescription('Activité par salon textuel.'))
    .addSubcommand((s) => s.setName('vocaux').setDescription('Temps vocal par salon.'))
    .addSubcommand((s) => s.setName('utilisateurs').setDescription('Classement d’activité des membres.')
        .addUserOption((o) => o.setName('utilisateur').setDescription('Afficher un membre en particulier.'))
        .addStringOption((o) => o.setName('type').setDescription('Classer par activité principale.')
            .addChoices({ name: 'Messages', value: 'messages' }, { name: 'Temps vocal', value: 'voice' })));

export const staffData = new SlashCommandBuilder()
    .setName('stats-staff')
    .setDescription('Statistiques complètes du serveur depuis toujours.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

function isStatsView(value: string): value is StatsView {
    return VIEWS.some((view) => view.value === value);
}

function compact(value: number): string {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`;
    return Math.floor(value).toLocaleString('fr-FR');
}

function duration(milliseconds: number): string {
    const totalMinutes = Math.floor(milliseconds / 60_000);
    const days = Math.floor(totalMinutes / 1_440);
    const hours = Math.floor((totalMinutes % 1_440) / 60);
    const minutes = totalMinutes % 60;
    if (days) return `${days} j ${hours} h`;
    if (hours) return `${hours} h ${minutes} min`;
    return `${minutes} min`;
}

function periodSelect(ownerId: string, guildId: string, view: StatsView, period: string, targetId: string): Raw {
    return actionRow({
        type: 3,
        custom_id: `${PREFIX}period:${ownerId}:${guildId}:${view}:${period}:${targetId}`,
        placeholder: STATS_PERIODS[period]?.label ?? STATS_PERIODS[DEFAULT_PERIOD].label,
        min_values: 1,
        max_values: 1,
        options: Object.entries(STATS_PERIODS).map(([value, option]) => ({
            label: option.label, value, default: value === period,
        })),
    });
}

function viewSelect(ownerId: string, guildId: string, view: StatsView, period: string, targetId: string): Raw {
    return actionRow({
        type: 3,
        custom_id: `${PREFIX}view:${ownerId}:${guildId}:${view}:${period}:${targetId}`,
        placeholder: `Vue : ${VIEWS.find((item) => item.value === view)?.label ?? 'Global'}`,
        min_values: 1,
        max_values: 1,
        options: VIEWS.map((option) => ({ label: option.label, value: option.value, default: option.value === view })),
    });
}

function showChannelRows(rows: ChannelStats[], voice: boolean): string {
    if (!rows.length) return 'Aucune activité enregistrée sur cette période.';
    return rows.map((row, index) => {
        const name = row.channelId === 'temp-voice-category' ? 'Salon vocal temporaire' : row.channelName;
        const value = voice ? duration(row.count) : `${compact(row.count)} message${row.count === 1 ? '' : 's'}`;
        return `**${index + 1}.** ${name} — **${value}**`;
    }).join('\n');
}

function showUserRows(
    rows: ReturnType<typeof userStats>,
    selectedUserId: string | null,
): string {
    if (!rows.length) {
        return selectedUserId
            ? `Aucune activité enregistrée pour <@${selectedUserId}> sur cette période.`
            : 'Aucune activité enregistrée sur cette période.';
    }
    if (selectedUserId) {
        const user = rows[0];
        return `**<@${user.userId}>**\nMessages : **${compact(user.messages)}**\nTemps vocal : **${duration(user.voiceMs)}**`;
    }
    return rows.map((user, index) =>
        `**${index + 1}.** <@${user.userId}> — **${compact(user.messages)}** messages · **${duration(user.voiceMs)}** vocal`,
    ).join('\n');
}

function statsBody(
    guildId: string,
    view: StatsView,
    since: number | null,
    until: number,
    targetId: string | null,
    sortBy: 'messages' | 'voice',
): string {
    if (view === 'salons') return `### Activité par salon textuel\n${showChannelRows(messageChannelStats(guildId, since, 15, until), false)}`;
    if (view === 'vocaux') return `### Temps vocal par salon\n${showChannelRows(voiceChannelStats(guildId, since, 15, until), true)}`;
    if (view === 'utilisateurs') {
        return `### ${targetId ? 'Activité du membre' : `Classement par ${sortBy === 'voice' ? 'temps vocal' : 'messages'}`}\n${
            showUserRows(userStats(guildId, since, sortBy, targetId ?? undefined, 15, until), targetId)
        }`;
    }

    const summary = globalStats(guildId, since, until);
    return `### Vue d’ensemble\nMessages : **${compact(summary.messages)}**\nTemps vocal : **${duration(summary.voiceMs)}**\nMembres actifs : **${compact(summary.activeUsers)}**`;
}

function dashboard(
    guildId: string,
    view: StatsView,
    period: string,
    ownerId: string,
    staff: boolean,
    targetId: string | null = null,
    sortBy: 'messages' | 'voice' = 'messages',
): Raw {
    const now = Date.now();
    const since = staff ? null : now - (STATS_PERIODS[period] ?? STATS_PERIODS[DEFAULT_PERIOD]).milliseconds;
    const title = staff ? 'Statistiques staff · depuis toujours' : `Statistiques · ${STATS_PERIODS[period]?.label ?? STATS_PERIODS[DEFAULT_PERIOD].label}`;
    const children: Raw[] = [
        textDisplay(`## ${title}\n${statsBody(guildId, view, since, now, targetId, sortBy)}`),
        separator(),
        viewSelect(ownerId, guildId, view, period, targetId ?? '-'),
    ];
    if (!staff) children.push(periodSelect(ownerId, guildId, view, period, targetId ?? '-'));
    if (staff) {
        children.push(separator());
        children.push(section(['Actions'], overflowMenu([{
            label: 'Envoyer publiquement',
            customId: `${PREFIX}publish:${ownerId}:${guildId}:${view}:${period}:${targetId ?? '-'}`,
            description: 'Publier cette vue dans le salon actuel.',
            emoji: '📨',
        }])));
    }
    return container(children);
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.guildId) {
        await interaction.reply(rawMessage(container([textDisplay('Cette commande est disponible uniquement dans un serveur.')])) as never);
        return;
    }
    const view = interaction.options.getSubcommand() as StatsView;
    if (!isStatsView(view)) throw new Error(`Vue de statistiques invalide : ${view}`);
    const target = view === 'utilisateurs' ? interaction.options.getUser('utilisateur') : null;
    const selectedType = view === 'utilisateurs' ? interaction.options.getString('type') : null;
    const sortBy = selectedType === 'voice' ? 'voice' : 'messages';
    await interaction.reply(rawMessage(dashboard(
        interaction.guildId, view, DEFAULT_PERIOD, interaction.user.id, false, target?.id ?? null, sortBy,
    ), false) as never);
}

export async function executeStaff(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.guildId) {
        await interaction.reply(rawMessage(container([textDisplay('Cette commande est disponible uniquement dans un serveur.')])) as never);
        return;
    }
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply(rawMessage(container([textDisplay('Cette commande est réservée aux administrateurs.')])) as never);
        return;
    }
    await interaction.reply(rawMessage(dashboard(
        interaction.guildId, 'global', 'all', interaction.user.id, true,
    )) as never);
}

export const componentPrefixes = [PREFIX];

function componentData(customId: string): {
    action: string; ownerId: string; guildId: string; view: StatsView; period: string; targetId: string;
} | null {
    const [prefix, action, ownerId, guildId, view, period, targetId] = customId.split(':');
    const viewValue = view ?? '';
    if (prefix !== 'stats' || !ownerId || !guildId || !isStatsView(viewValue)
        || (!period || (period !== 'all' && !STATS_PERIODS[period])) || !targetId) return null;
    return { action: action ?? '', ownerId, guildId, view: viewValue, period, targetId };
}

export async function handleComponent(interaction: MessageComponentInteraction): Promise<void> {
    const parsed = componentData(interaction.customId);
    if (!parsed) {
        await interaction.reply(rawMessage(container([textDisplay('Cette vue de statistiques n’est plus valide.')])) as never);
        return;
    }
    const { action, ownerId, guildId, view, targetId } = parsed;
    if (interaction.user.id !== ownerId || interaction.guildId !== guildId) {
        await interaction.reply(rawMessage(container([textDisplay('Seule la personne ayant ouvert ces statistiques peut les modifier.')])) as never);
        return;
    }
    if (parsed.period === 'all' && !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply(rawMessage(container([textDisplay('Cette vue staff est réservée aux administrateurs.')])) as never);
        return;
    }

    if (action === 'publish') {
        const channel = interaction.channel;
        if (!channel?.isTextBased() || !('send' in channel)) {
            await interaction.reply(rawMessage(container([textDisplay('Impossible de publier dans ce salon.')])) as never);
            return;
        }
        await channel.send(rawMessage(dashboard(guildId, view, parsed.period, ownerId, true, targetId === '-' ? null : targetId), false) as never);
        await interaction.reply(rawMessage(container([textDisplay('Les statistiques ont été envoyées publiquement.')])) as never);
        return;
    }

    if (!interaction.isStringSelectMenu() || (action !== 'view' && action !== 'period')) {
        await interaction.reply(rawMessage(container([textDisplay('Cette action de statistiques n’est pas valide.')])) as never);
        return;
    }

    const selected = interaction.values[0];
    const nextView: StatsView = action === 'view' && isStatsView(selected ?? '') ? selected as StatsView : view;
    const nextPeriod = action === 'period' && STATS_PERIODS[selected ?? ''] ? selected! : parsed.period;
    if (action === 'period' && !STATS_PERIODS[selected ?? '']) {
        await interaction.reply(rawMessage(container([textDisplay('Cette période de statistiques n’est pas valide.')])) as never);
        return;
    }
    await interaction.update(rawEdit(dashboard(
        guildId,
        nextView,
        nextPeriod,
        ownerId,
        parsed.period === 'all',
        targetId === '-' ? null : targetId,
    )) as never);
}
