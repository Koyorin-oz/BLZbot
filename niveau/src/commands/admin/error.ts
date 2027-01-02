import {
  ActionRowBuilder,
  AutocompleteInteraction,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  ContainerBuilder,
  Interaction,
  MessageFlags,
  PermissionFlagsBits,
  PermissionsBitField,
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import {
  getErrorReport,
  listErrorReports,
  suggestErrorReports,
  type ErrorReport,
} from "../../services/error-reports";
import { fail, v2Edit } from "../../ui/containers";

const PREFIX = "error-report:";
const PAGE_SIZE = 8;

type AdminInteraction = Interaction & {
  memberPermissions?: PermissionsBitField | null;
};

function isAdministrator(interaction: Interaction): boolean {
  return (
    (interaction as AdminInteraction).memberPermissions?.has(
      PermissionFlagsBits.Administrator,
    ) ?? false
  );
}

function formatParisDate(timestamp: number): string {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("day")}/${value("month")}/${value("year")} ${value("hour")}:${value("minute")}:${value("second")}`;
}

function userLabel(report: ErrorReport): string {
  if (!report.user_id) return "Système";
  const username = report.username ? `@${report.username}` : "Utilisateur";
  return `${username} (\`${report.user_id}\`)`;
}

function button(
  customId: string,
  label: string,
  style = ButtonStyle.Secondary,
  disabled = false,
): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(label)
    .setStyle(style)
    .setDisabled(disabled);
}

export const data = new SlashCommandBuilder()
  .setName("error")
  .setNameLocalizations({ fr: "erreur" })
  .setDescription("Consulter les rapports d’erreur (admin only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((option) =>
    option
      .setName("id")
      .setDescription("Afficher un rapport précis.")
      .setAutocomplete(true),
  );

export function errorListContainer(
  ownerId: string,
  requestedPage: number,
): ContainerBuilder {
  const page = Math.max(0, Math.floor(requestedPage));
  const first = listErrorReports(PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages - 1);
  const reports =
    currentPage === page
      ? first.reports
      : listErrorReports(PAGE_SIZE, currentPage * PAGE_SIZE).reports;
  const container = new ContainerBuilder().setAccentColor(0xed4245);
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## Rapports d’erreur\n**${first.total}** erreur${first.total === 1 ? "" : "s"} enregistrée${first.total === 1 ? "" : "s"} - Page **${currentPage + 1}/${totalPages}**`,
    ),
  );

  if (reports.length === 0) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent("Aucune erreur enregistrée."),
      );
  }

  for (const report of reports) {
    const label = `**${report.id}** — ${userLabel(report)}\n${formatParisDate(report.created_at)}`;
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(label))
        .setButtonAccessory(
          button(
            `${PREFIX}view:${ownerId}:${currentPage}:${report.id}:0`,
            "Détail",
          ),
        ),
    );
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
  }

  if (totalPages > 1) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button(
          `${PREFIX}list:${ownerId}:${currentPage - 1}`,
          "◀️",
          ButtonStyle.Secondary,
          currentPage === 0,
        ),
        button(
          `${PREFIX}list:${ownerId}:${currentPage + 1}`,
          "▶️",
          ButtonStyle.Secondary,
          currentPage >= totalPages - 1,
        ),
      ),
    );
  }
  return container;
}

function splitText(value: string, maxLength: number): string[] {
  const text = value || "(aucune trace fournie)";
  const chunks: string[] = [];
  for (let start = 0; start < text.length; ) {
    let end = Math.min(start + maxLength, text.length);
    if (end < text.length) {
      const lineBreak = text.lastIndexOf("\n", end);
      if (lineBreak > start + maxLength * 0.6) end = lineBreak + 1;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

function codeFence(value: string): string {
  const runs = value.match(/`+/g) ?? [];
  return "`".repeat(Math.max(3, ...runs.map((run) => run.length + 1)));
}

export function errorDetailContainer(
  report: ErrorReport,
  ownerId: string,
  listPage: number,
  requestedStackPage: number,
): ContainerBuilder {
  const header = [
    `ID: ${report.id}`,
    `Niveau: ${report.level}`,
    `Type: ${report.error_name}`,
    `Fichier: ${report.source_file ?? "non identifié"}`,
    `Utilisateur: ${report.username ?? "non associé"}${report.user_id ? ` (${report.user_id})` : ""}`,
    `Serveur: ${report.guild_name ?? "non associé"}${report.guild_id ? ` (${report.guild_id})` : ""}`,
    `Salon: ${report.channel_name ?? "non associé"}${report.channel_id ? ` (${report.channel_id})` : ""}`,
    `Commande: ${report.command_name ?? "non associée"}`,
    `Source: ${report.source ?? "application"}`,
    `Date: ${new Date(report.created_at).toISOString()}`,
    "Trace complète :",
  ].join("\n");
  const trace = report.stack.includes(report.message)
    ? report.stack
    : `Message: ${report.message}\n\n${report.stack}`;
  const chunks = splitText(trace, Math.max(700, 2600 - header.length));
  const page = Math.min(
    Math.max(0, Math.floor(requestedStackPage)),
    chunks.length - 1,
  );
  const body = `${header}\n${chunks[page]}`;
  const fence = codeFence(body);
  const container = new ContainerBuilder()
    .setAccentColor(0xed4245)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## Rapport \`${report.id}\`\n${formatParisDate(report.created_at)} - <t:${Math.floor(report.created_at / 1000)}:R> - Page **${page + 1}/${chunks.length}**`,
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${fence}text\n${body}\n${fence}`),
    );

  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      button(
        `${PREFIX}detail:${ownerId}:${listPage}:${report.id}:${page - 1}`,
        "◀️",
        ButtonStyle.Secondary,
        page === 0,
      ),
      button(`${PREFIX}list:${ownerId}:${listPage}`, "Retour"),
      button(
        `${PREFIX}detail:${ownerId}:${listPage}:${report.id}:${page + 1}`,
        "▶️",
        ButtonStyle.Secondary,
        page >= chunks.length - 1,
      ),
    ),
  );
  return container;
}

export async function executeErrorCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!isAdministrator(interaction)) {
    await interaction.reply(
      fail("Cette commande est réservée aux administrateurs."),
    );
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const id = interaction.options.getString("id");
  if (id) {
    const report = getErrorReport(id);
    if (!report) {
      await interaction.editReply(
        v2Edit(
          fail(`Aucun rapport trouvé pour l’identifiant \`${id}\`.`)
            .components[0],
        ),
      );
      return;
    }
    await interaction.editReply(
      v2Edit(errorDetailContainer(report, interaction.user.id, 0, 0)),
    );
    return;
  }
  await interaction.editReply(
    v2Edit(errorListContainer(interaction.user.id, 0)),
  );
}

export async function autocompleteErrorCommand(
  interaction: AutocompleteInteraction,
): Promise<void> {
  if (!isAdministrator(interaction)) {
    await interaction.respond([]);
    return;
  }
  const query = interaction.options.getFocused();
  const reports = suggestErrorReports(query);
  await interaction.respond(
    reports.map((report) => ({
      name: `${report.id} - ${report.username ?? "Système"} - ${formatParisDate(report.created_at)}`.slice(
        0,
        100,
      ),
      value: report.id,
    })),
  );
}

export const componentPrefixes = [PREFIX];

export async function handleErrorComponent(
  interaction: Interaction,
): Promise<boolean> {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX))
    return false;
  const [, action, ownerId, pageText, reportId, stackPageText] =
    interaction.customId.split(":");

  if (ownerId !== interaction.user.id) {
    await interaction.reply(fail("Ce panneau ne vous appartient pas."));
    return true;
  }
  if (!isAdministrator(interaction)) {
    await interaction.reply(
      fail("Cette commande est réservée aux administrateurs."),
    );
    return true;
  }

  const listPage = Number(pageText);
  if (!Number.isInteger(listPage) || listPage < 0) {
    await interaction.reply(fail("Cette page n’est plus valide."));
    return true;
  }

  let container: ContainerBuilder;
  if (action === "list") {
    container = errorListContainer(ownerId, listPage);
  } else if (action === "view" || action === "detail") {
    const report = reportId ? getErrorReport(reportId) : null;
    const stackPage = action === "view" ? 0 : Number(stackPageText);
    if (!report || !Number.isInteger(stackPage) || stackPage < 0) {
      await interaction.reply(
        fail("Ce rapport n’existe plus ou cette page n’est plus valide."),
      );
      return true;
    }
    container = errorDetailContainer(report, ownerId, listPage, stackPage);
  } else {
    await interaction.reply(fail("Cette action n’est plus valide."));
    return true;
  }

  await interaction.deferUpdate();
  await interaction.editReply(v2Edit(container));
  return true;
}

export const execute = executeErrorCommand;
export const autocomplete = autocompleteErrorCommand;
export const handleComponent = handleErrorComponent;
