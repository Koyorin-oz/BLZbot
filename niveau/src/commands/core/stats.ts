import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  MessageComponentInteraction,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import {
  ChannelStats,
  globalStats,
  messageChannelCount,
  messageChannelStats,
  personalStats,
  STATS_PERIODS,
  StatsView,
  userStats,
  userStatsCount,
  voiceChannelCount,
  voiceChannelStats,
} from "../../services/stats";
import { LeaderRowInput, renderLeaderboard } from "../../render/leaderboard";
import { ProfileStatsCardInput, renderPersonalStats } from "../../render/stats-profile";
import { COLORS, card, row } from "../../ui/containers";
import {
  Raw,
  container,
  overflowMenu,
  rawEdit,
  rawMessage,
  section,
  separator,
  textDisplay,
} from "../../ui/raw";
import { userAvatars } from "../../utils/discord";

const PREFIX = "stats:";
const DEFAULT_PERIOD = "48h";
const PAGE_SIZE = 5;
const VIEWS: Array<{ value: StatsView; label: string }> = [
  { value: "global", label: "Global" },
  { value: "salons", label: "Salons textuels" },
  { value: "vocaux", label: "Salons vocaux" },
  { value: "utilisateurs", label: "Utilisateurs" },
  { value: "profil", label: "Profil" },
];

export const data = new SlashCommandBuilder()
  .setName("stats")
  .setDescription("Consulter les statistiques d’activité du serveur.")
  .addSubcommand((s) =>
    s.setName("global").setDescription("Vue d’ensemble des activités."),
  )
  .addSubcommand((s) =>
    s.setName("salons").setDescription("Activité par salon textuel."),
  )
  .addSubcommand((s) =>
    s.setName("vocaux").setDescription("Temps vocal par salon."),
  )
  .addSubcommand((s) =>
    s
      .setName("utilisateurs")
      .setDescription("Classement d’activité des membres.")
      .addUserOption((o) =>
        o
          .setName("utilisateur")
          .setDescription("Afficher un membre en particulier."),
      )
      .addStringOption((o) =>
        o
          .setName("type")
          .setDescription("Classer par activité principale.")
          .addChoices(
            { name: "Messages", value: "messages" },
            { name: "Temps vocal", value: "voice" },
          ),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName("profil")
      .setDescription("Tes statistiques personnelles sur une période.")
      .addUserOption((o) =>
        o
          .setName("utilisateur")
          .setDescription("Voir les statistiques d’un autre membre."),
      ),
  );

export const staffData = new SlashCommandBuilder()
  .setName("stats-staff")
  .setDescription("Statistiques complètes du serveur depuis toujours.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

interface StatsPage {
  title: string;
  summary?: string;
  rows: LeaderRowInput[];
  total: number;
  page: number;
  totalPages: number;
  emptyText: string;
  profile?: ProfileStatsCardInput;
}

interface StatsPanel {
  components: Raw;
  file: AttachmentBuilder;
}

function isStatsView(value: string): value is StatsView {
  return VIEWS.some((view) => view.value === value);
}

function notice(message: string, success = false): Raw {
  return container([textDisplay(`${success ? "✅" : "❌"} ${message}`)]);
}

function compact(value: number): string {
  if (value >= 1_000_000)
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (value >= 1_000)
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return Math.floor(value).toLocaleString("fr-FR");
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

function pageBounds(
  total: number,
  requestedPage: number,
): { page: number; totalPages: number; offset: number } {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(0, Math.trunc(requestedPage)), totalPages - 1);
  return { page, totalPages, offset: page * PAGE_SIZE };
}

function selectRow(
  menu: StringSelectMenuBuilder,
): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

function periodSelect(
  ownerId: string,
  guildId: string,
  view: StatsView,
  period: string,
  targetId: string,
  sortBy: "messages" | "voice",
): ActionRowBuilder<StringSelectMenuBuilder> {
  return selectRow(
    new StringSelectMenuBuilder()
      .setCustomId(
        `${PREFIX}period:${ownerId}:${guildId}:${view}:${period}:${targetId}:${sortBy === "voice" ? "v" : "m"}:0`,
      )
      .setPlaceholder(
        STATS_PERIODS[period]?.label ?? STATS_PERIODS[DEFAULT_PERIOD].label,
      )
      .addOptions(
        Object.entries(STATS_PERIODS).map(([value, option]) => ({
          label: option.label,
          value,
          default: value === period,
        })),
      ),
  );
}

function viewSelect(
  ownerId: string,
  guildId: string,
  view: StatsView,
  period: string,
  targetId: string,
  sortBy: "messages" | "voice",
): ActionRowBuilder<StringSelectMenuBuilder> {
  return selectRow(
    new StringSelectMenuBuilder()
      .setCustomId(
        `${PREFIX}view:${ownerId}:${guildId}:${view}:${period}:${targetId}:${sortBy === "voice" ? "v" : "m"}:0`,
      )
      .setPlaceholder(
        `Vue : ${VIEWS.find((item) => item.value === view)?.label ?? "Global"}`,
      )
      .addOptions(
        VIEWS.map((option) => ({
          label: option.label,
          value: option.value,
          default: option.value === view,
        })),
      ),
  );
}

export function navigationRow(
  ownerId: string,
  guildId: string,
  view: StatsView,
  period: string,
  targetId: string,
  sortBy: "messages" | "voice",
  page: number,
  totalPages: number,
): ActionRowBuilder<ButtonBuilder> {
  const makeId = (action: "before" | "after", nextPage: number): string =>
    `${PREFIX}${action}:${ownerId}:${guildId}:${view}:${period}:${targetId}:${sortBy === "voice" ? "v" : "m"}:${nextPage}`;
  return row(
    new ButtonBuilder()
      .setCustomId(makeId("before", Math.max(0, page - 1)))
      .setLabel("Avant")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page === 0),
    new ButtonBuilder()
      .setCustomId(makeId("after", Math.min(totalPages - 1, page + 1)))
      .setLabel("Après")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages - 1),
  );
}

function channelRows(
  rows: ChannelStats[],
  view: "salons" | "vocaux",
  max: number,
): LeaderRowInput[] {
  return rows.map((item, index) => {
    const voice = view === "vocaux";
    const name =
      item.channelId === "temp-voice-category"
        ? "Salon vocal temporaire"
        : item.channelName;
    return {
      position: index + 1,
      name,
      value: voice
        ? duration(item.count)
        : `${compact(item.count)} message${item.count === 1 ? "" : "s"}`,
      valueParts: [
        {
          emojiSlug: voice ? "1f399" : "1f4ac",
          value: voice ? duration(item.count) : compact(item.count),
        },
      ],
      ratio: max > 0 ? item.count / max : 0,
    };
  });
}

async function loadStatsPage(
  client: ChatInputCommandInteraction["client"],
  guildId: string,
  view: StatsView,
  period: string,
  targetId: string | null,
  sortBy: "messages" | "voice",
  requestedPage: number,
  staff: boolean,
): Promise<StatsPage> {
  const now = Date.now();
  const since = staff
    ? null
    : now -
      (STATS_PERIODS[period] ?? STATS_PERIODS[DEFAULT_PERIOD]).milliseconds;
  if (view === "profil") {
    if (!targetId) throw new Error("La vue profil nécessite un utilisateur cible.");
    const user =
      client.users.cache.get(targetId) ??
      (await client.users.fetch(targetId).catch(() => null));
    const stats = personalStats(
      guildId,
      targetId,
      since,
      now,
      since === null
        ? null
        : (STATS_PERIODS[period] ?? STATS_PERIODS[DEFAULT_PERIOD]).milliseconds,
    );
    return {
      title: "Statistiques de profil",
      rows: [],
      total: 1,
      page: 0,
      totalPages: 1,
      emptyText: "Aucune activité enregistrée sur cette période.",
      profile: {
        displayName: user?.globalName ?? user?.username ?? "Membre",
        avatarUrl: user?.displayAvatarURL({ extension: "png", size: 256 }) ?? null,
        periodLabel: staff
          ? "Depuis toujours"
          : (STATS_PERIODS[period] ?? STATS_PERIODS[DEFAULT_PERIOD]).label,
        stats,
      },
    };
  }
  const count =
    view === "salons"
      ? messageChannelCount(guildId, since, now)
      : view === "vocaux"
        ? voiceChannelCount(guildId, since, now)
        : userStatsCount(
            guildId,
            since,
            view === "utilisateurs" ? (targetId ?? undefined) : undefined,
            now,
          );
  const bounds = pageBounds(count, requestedPage);

  if (view === "salons" || view === "vocaux") {
    const results =
      view === "salons"
        ? messageChannelStats(guildId, since, PAGE_SIZE, now, bounds.offset)
        : voiceChannelStats(guildId, since, PAGE_SIZE, now, bounds.offset);
    const max = results.reduce(
      (highest, item) => Math.max(highest, item.count),
      0,
    );
    return {
      title:
        view === "salons"
          ? "Activité par salon textuel"
          : "Temps vocal par salon",
      rows: channelRows(results, view, max),
      total: count,
      ...bounds,
      emptyText: "Aucune activité enregistrée sur cette période.",
    };
  }

  const summary = view === "global" ? globalStats(guildId, since, now) : null;
  const users = userStats(
    guildId,
    since,
    sortBy,
    view === "utilisateurs" ? (targetId ?? undefined) : undefined,
    PAGE_SIZE,
    now,
    bounds.offset,
  );
  const avatars = await userAvatars(
    client,
    users.map((user) => user.userId),
  );
  const max = users.reduce(
    (highest, user) =>
      Math.max(highest, sortBy === "voice" ? user.voiceMs : user.messages),
    0,
  );
  const rows: LeaderRowInput[] = users.map((user, index) => ({
    position: bounds.offset + index + 1,
    name: user.username,
    value: `${compact(user.messages)} - ${duration(user.voiceMs)}`,
    valueParts: [
      { emojiSlug: "1f4ac", value: compact(user.messages) },
      { emojiSlug: "1f399", value: duration(user.voiceMs) },
    ],
    ratio:
      max > 0 ? (sortBy === "voice" ? user.voiceMs : user.messages) / max : 0,
    avatarUrl: avatars.get(user.userId),
  }));

  return {
    title:
      view === "global"
        ? "Membres les plus actifs"
        : targetId
          ? "Statistiques du membre"
          : `Classement par ${sortBy === "voice" ? "temps vocal" : "messages"}`,
    summary: summary
      ? `👥 **\`${compact(summary.activeUsers)} membres enregistrés\`**  -  💬 **\`${compact(summary.messages)} messages\`**  -  🎙 **\`${duration(summary.voiceMs)}\`**`
      : undefined,
    rows,
    total: count,
    ...bounds,
    emptyText:
      targetId && view === "utilisateurs"
        ? "Aucune activité enregistrée pour ce membre sur cette période."
        : "Aucune activité enregistrée sur cette période.",
  };
}

async function dashboard(
  client: ChatInputCommandInteraction["client"],
  guildId: string,
  view: StatsView,
  period: string,
  ownerId: string,
  staff: boolean,
  targetId: string | null = null,
  sortBy: "messages" | "voice" = "messages",
  requestedPage = 0,
  includeStaffActions = false,
): Promise<StatsPanel> {
  const result = await loadStatsPage(
    client,
    guildId,
    view,
    period,
    targetId,
    sortBy,
    requestedPage,
    staff,
  );
  const image = result.profile
    ? await renderPersonalStats(result.profile)
    : await renderLeaderboard({
        title: result.title,
        accent: "#5865f2",
        rows: result.rows,
        emptyText: result.emptyText,
        showProgressBar: false,
      });
  const controls = [
    viewSelect(ownerId, guildId, view, period, targetId ?? "-", sortBy),
    ...(staff
      ? []
      : [
          periodSelect(ownerId, guildId, view, period, targetId ?? "-", sortBy),
        ]),
    ...(view === "profil"
      ? []
      : [
          navigationRow(
            ownerId,
            guildId,
            view,
            period,
            targetId ?? "-",
            sortBy,
            result.page,
            result.totalPages,
          ),
        ]),
  ];
  const title = staff
    ? `Statistiques staff - depuis toujours`
    : `Statistiques - ${STATS_PERIODS[period]?.label ?? STATS_PERIODS[DEFAULT_PERIOD].label}`;
  const imageAlt = result.profile
    ? `${result.profile.displayName} : ${compact(result.profile.stats.messages)} messages, ${duration(result.profile.stats.voiceMs)} vocal.`
    : `${result.title}, page ${result.page + 1} sur ${result.totalPages}. ${
        result.rows.map((item) => `${item.name} : ${item.value}`).join("; ") ||
        result.emptyText
      }`;
  const cardJson = card({
    title,
    description: result.profile
      ? `### ${result.profile.displayName} · ${result.profile.periodLabel}`
      : result.summary
        ? `${result.summary}\n### ${result.title}`
        : `### ${result.title}`,
    color: COLORS.main,
    image: "stats.png",
    imageAlt,
    footer: `Page **${result.page + 1}**/${result.totalPages}`,
    rows: controls,
  }).toJSON() as unknown as Raw;

  let panel = cardJson;
  if (includeStaffActions) {
    const children = [
      ...(cardJson.components as Raw[]),
      separator(),
      section(
        ["Actions"],
        overflowMenu([
          {
            label: "Envoyer publiquement",
            customId: `${PREFIX}publish:${ownerId}:${guildId}:${view}:all:${targetId ?? "-"}:${sortBy === "voice" ? "v" : "m"}:0`,
            description: "Publier cette vue dans le salon actuel.",
          },
        ]),
      ),
    ];
    panel = { ...cardJson, components: children };
  }

  return {
    components: panel,
    file: new AttachmentBuilder(image, { name: "stats.png" }),
  };
}

function isPanelViewSelection(value: string): value is StatsView {
  return isStatsView(value);
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply(
      rawMessage(
        notice("Cette commande est disponible uniquement dans un serveur."),
      ) as never,
    );
    return;
  }
  const view = interaction.options.getSubcommand() as StatsView;
  if (!isStatsView(view))
    throw new Error(`Vue de statistiques invalide : ${view}`);
  const target =
    view === "profil"
      ? interaction.options.getUser("utilisateur") ?? interaction.user
      : view === "utilisateurs"
        ? interaction.options.getUser("utilisateur")
        : null;
  const sortBy =
    view === "utilisateurs" && interaction.options.getString("type") === "voice"
      ? "voice"
      : "messages";
  await interaction.deferReply();
  const result = await dashboard(
    interaction.client,
    interaction.guildId,
    view,
    DEFAULT_PERIOD,
    interaction.user.id,
    false,
    target?.id ?? null,
    sortBy,
  );
  await interaction.editReply(
    rawEdit(result.components, [result.file]) as never,
  );
}

export async function executeStaff(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply(
      rawMessage(
        notice("Cette commande est disponible uniquement dans un serveur."),
      ) as never,
    );
    return;
  }
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply(
      rawMessage(
        notice("Cette commande est réservée aux administrateurs."),
      ) as never,
    );
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const result = await dashboard(
    interaction.client,
    interaction.guildId,
    "global",
    "all",
    interaction.user.id,
    true,
    null,
    "messages",
    0,
    true,
  );
  await interaction.editReply(
    rawEdit(result.components, [result.file]) as never,
  );
}

export const componentPrefixes = [PREFIX];

interface StatsComponentData {
  action: string;
  ownerId: string;
  guildId: string;
  view: StatsView;
  period: string;
  targetId: string;
  sortBy: "messages" | "voice";
  page: number;
}

function componentData(customId: string): StatsComponentData | null {
  const [
    prefix,
    action,
    ownerId,
    guildId,
    view,
    period,
    targetId,
    sortCode,
    pageText,
  ] = customId.split(":");
  const viewValue = view ?? "";
  const page = Number(pageText);
  if (
    prefix !== "stats" ||
    !ownerId ||
    !guildId ||
    !isStatsView(viewValue) ||
    !period ||
    (period !== "all" && !STATS_PERIODS[period]) ||
    !targetId ||
    (sortCode !== "m" && sortCode !== "v") ||
    !Number.isInteger(page) ||
    page < 0
  )
    return null;
  return {
    action: action ?? "",
    ownerId,
    guildId,
    view: viewValue,
    period,
    targetId,
    sortBy: sortCode === "v" ? "voice" : "messages",
    page,
  };
}

export async function handleComponent(
  interaction: MessageComponentInteraction,
): Promise<void> {
  const parsed = componentData(interaction.customId);
  if (!parsed) {
    await interaction.reply(
      rawMessage(
        notice("Cette vue de statistiques n’est plus valide."),
      ) as never,
    );
    return;
  }
  const { action, ownerId, guildId, view, targetId, sortBy } = parsed;
  if (interaction.user.id !== ownerId || interaction.guildId !== guildId) {
    await interaction.reply(
      rawMessage(
        notice(
          "Seule la personne ayant ouvert ces statistiques peut les modifier.",
        ),
      ) as never,
    );
    return;
  }
  const staff = parsed.period === "all";
  if (
    staff &&
    !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
  ) {
    await interaction.reply(
      rawMessage(
        notice("Cette vue staff est réservée aux administrateurs."),
      ) as never,
    );
    return;
  }

  if (action === "publish") {
    const channel = interaction.channel;
    if (!staff || !channel?.isTextBased() || !("send" in channel)) {
      await interaction.reply(
        rawMessage(notice("Impossible de publier dans ce salon.")) as never,
      );
      return;
    }
    const result = await dashboard(
      interaction.client,
      guildId,
      view,
      "all",
      ownerId,
      true,
      targetId === "-" ? (view === "profil" ? ownerId : null) : targetId,
      sortBy,
      parsed.page,
      false,
    );
    await channel.send(
      rawMessage(result.components, false, [result.file]) as never,
    );
    await interaction.reply(
      rawMessage(
        notice("Les statistiques ont été envoyées publiquement.", true),
      ) as never,
    );
    return;
  }

  let nextView = view;
  let nextPeriod = parsed.period;
  let nextPage = parsed.page;
  if (action === "before" || action === "after") {
    if (!interaction.isButton()) {
      await interaction.reply(
        rawMessage(
          notice("Cette action de pagination n’est pas valide."),
        ) as never,
      );
      return;
    }
  } else if (action === "view" || action === "period") {
    if (!interaction.isStringSelectMenu()) {
      await interaction.reply(
        rawMessage(
          notice("Cette sélection de statistiques n’est pas valide."),
        ) as never,
      );
      return;
    }
    const selected = interaction.values[0] ?? "";
    if (action === "view") {
      if (!isPanelViewSelection(selected)) {
        await interaction.reply(
          rawMessage(
            notice("Cette vue de statistiques n’est pas valide."),
          ) as never,
        );
        return;
      }
      nextView = selected;
    } else {
      if (!STATS_PERIODS[selected]) {
        await interaction.reply(
          rawMessage(
            notice("Cette période de statistiques n’est pas valide."),
          ) as never,
        );
        return;
      }
      nextPeriod = selected;
    }
    nextPage = 0;
  } else {
    await interaction.reply(
      rawMessage(
        notice("Cette action de statistiques n’est pas valide."),
      ) as never,
    );
    return;
  }

  await interaction.deferUpdate();
  const selectedTargetId =
    targetId === "-" ? (nextView === "profil" ? ownerId : null) : targetId;
  const result = await dashboard(
    interaction.client,
    guildId,
    nextView,
    nextPeriod,
    ownerId,
    staff,
    selectedTargetId,
    sortBy,
    nextPage,
    staff,
  );
  await interaction.editReply(
    rawEdit(result.components, [result.file]) as never,
  );
}
