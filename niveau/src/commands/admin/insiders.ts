// DESTINATION: niveau/src/commands/admin/insiders.ts  (remplace insiders.js — COMPORTEMENT INCHANGÉ)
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
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder,
  UserSelectMenuBuilder,
} from "discord.js";
import {
  addInsiderUser,
  readInsiderUserIds,
  removeInsiderUser,
} from "../../utils/insider-access";
import logger = require("../../utils/logger");

const COMPONENT_PREFIX = "insiders:";
const PAGE_SIZE = 10;

type AnyInteraction = Interaction & {
  memberPermissions?: import("discord.js").PermissionsBitField | null;
};

const isAdministrator = (i: AnyInteraction): boolean =>
  i.memberPermissions?.has(PermissionFlagsBits.Administrator) || false;

function getMemberLabel(interaction: Interaction, userId: string): string {
  const member = interaction.guild?.members.cache.get(userId);
  const user = member?.user || interaction.client.users.cache.get(userId);
  return user
    ? `${member?.displayName || user.globalName || user.username} (@${user.username})`
    : userId;
}

async function findMatchingUserIds(
  interaction: Interaction,
  query: string | null,
): Promise<string[]> {
  const acceptedUserIds = readInsiderUserIds();
  const value = String(query || "").trim();
  if (!value) return acceptedUserIds;

  const normalized = value.replace(/^<@!?(\d+)>$/, "$1").toLowerCase();
  const matchedIds = new Set<string>();
  for (const userId of acceptedUserIds) {
    const member = interaction.guild?.members.cache.get(userId);
    const user = member?.user || interaction.client.users.cache.get(userId);
    const searchable = [
      userId,
      user?.username,
      user?.globalName,
      member?.displayName,
    ].filter(Boolean) as string[];
    if (searchable.some((entry) => entry.toLowerCase().includes(normalized)))
      matchedIds.add(userId);
  }
  if (!/^\d{17,20}$/.test(normalized) && interaction.guild) {
    try {
      const members = await interaction.guild.members.fetch({
        query: value,
        limit: 25,
      });
      for (const [userId] of members)
        if (acceptedUserIds.includes(userId)) matchedIds.add(userId);
    } catch (error) {
      logger.warn(
        `[insiders] Recherche des membres impossible : ${(error as Error)?.message || error}`,
      );
    }
  }
  return acceptedUserIds.filter((userId) => matchedIds.has(userId));
}

function buildInsiderList(
  interaction: Interaction,
  ownerId: string,
  page: number,
  userIds: string[],
) {
  const totalPages = Math.max(1, Math.ceil(userIds.length / PAGE_SIZE));
  const currentPage = Math.min(Math.max(page, 0), totalPages - 1);
  const pageIds = userIds.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  );
  const container = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `# 🛡️ Liste des insiders\n**${userIds.length}** utilisateur${userIds.length > 1 ? "s" : ""} autorisé${userIds.length > 1 ? "s" : ""}.`,
    ),
  );
  if (pageIds.length === 0)
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent("Aucun insider trouvé."),
    );

  for (const userId of pageIds) {
    const removeButton = new ButtonBuilder()
      .setCustomId(
        `${COMPONENT_PREFIX}remove:${ownerId}:${currentPage}:${userId}`,
      )
      .setLabel("Retirer")
      .setStyle(ButtonStyle.Danger);
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `**${getMemberLabel(interaction, userId)}**\n<@${userId}> - \`${userId}\``,
          ),
        )
        .setButtonAccessory(removeButton),
    );
  }
  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Page **${currentPage + 1}/${totalPages}**`,
      ),
    );

  const components: Array<ContainerBuilder | ActionRowBuilder<ButtonBuilder>> =
    [container];
  if (totalPages > 1) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${COMPONENT_PREFIX}page:${ownerId}:${currentPage - 1}`)
          .setLabel("◀️")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage === 0),
        new ButtonBuilder()
          .setCustomId(`${COMPONENT_PREFIX}page:${ownerId}:${currentPage + 1}`)
          .setLabel("▶️")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(currentPage === totalPages - 1),
      ),
    );
  }
  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${COMPONENT_PREFIX}add:${ownerId}`)
        .setLabel("Ajouter un insider")
        .setStyle(ButtonStyle.Success),
    ),
  );
  return {
    components,
    flags: MessageFlags.IsComponentsV2 as const,
    allowedMentions: { parse: [] as never[] },
  };
}

type ComponentInteraction =
  | import("discord.js").ButtonInteraction
  | import("discord.js").UserSelectMenuInteraction;

export const componentPrefixes = [COMPONENT_PREFIX];

export async function handleComponent(
  interaction: ComponentInteraction,
): Promise<boolean> {
  if (!interaction.customId?.startsWith(COMPONENT_PREFIX)) return false;
  const [, action, ownerId, value, targetId] = interaction.customId.split(":");
  const deny = (content: string) =>
    interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (ownerId !== interaction.user.id) {
    await deny("❌ Cette liste ne vous appartient pas.");
    return true;
  }
  if (!isAdministrator(interaction)) {
    await deny(
      "❌ Seuls les administrateurs peuvent gérer la liste des insiders.",
    );
    return true;
  }
  if (ownerId === targetId) {
    await deny(
      "❌ Vous ne pouvez pas vous retirer vous-même de la liste des insiders.",
    );
    return true;
  }

  if (interaction.isButton() && action === "add") {
    const userSelect = new UserSelectMenuBuilder()
      .setCustomId(`${COMPONENT_PREFIX}select:${ownerId}`)
      .setPlaceholder("Rechercher un utilisateur à ajouter")
      .setMinValues(1)
      .setMaxValues(1);
    await interaction.reply({
      content: "Choisis l’utilisateur à ajouter à la liste des insiders.",
      components: [
        new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(userSelect),
      ],
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }
  if (interaction.isUserSelectMenu() && action === "select") {
    const userId = interaction.values[0];
    const added = addInsiderUser(userId);
    await interaction.update({
      content: added
        ? `✅ <@${userId}> a été ajouté à la liste des insiders.`
        : `ℹ️ <@${userId}> est déjà dans la liste des insiders.`,
      components: [],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  if (interaction.isButton() && action === "remove") {
    const page = Number(value);
    if (
      !/^\d{17,20}$/.test(targetId || "") ||
      !Number.isInteger(page) ||
      page < 0
    ) {
      await deny("❌ Cette action n’est plus valide.");
      return true;
    }
    removeInsiderUser(targetId);
    await interaction.deferUpdate();
    await interaction.editReply(
      buildInsiderList(interaction, ownerId, page, readInsiderUserIds()),
    );
    return true;
  }
  if (interaction.isButton() && action === "page") {
    const page = Number(value);
    if (!Number.isInteger(page) || page < 0) {
      await deny("❌ Cette page n’est plus valide.");
      return true;
    }
    await interaction.deferUpdate();
    await interaction.editReply(
      buildInsiderList(interaction, ownerId, page, readInsiderUserIds()),
    );
    return true;
  }
  await deny("❌ Cette action n’est plus valide.");
  return true;
}

export const insiderOnly = true;

export const data = new SlashCommandBuilder()
  .setName("insiders")
  .setDescription("Gérer la liste des utilisateurs BLZ Insider.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((o) =>
    o
      .setName("rechercher")
      .setDescription("Rechercher un insider par nom ou identifiant.")
      .setAutocomplete(true),
  );

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!isAdministrator(interaction)) {
    await interaction.reply({
      content:
        "❌ Seuls les administrateurs peuvent gérer la liste des insiders.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const userIds = await findMatchingUserIds(
    interaction,
    interaction.options.getString("rechercher"),
  );
  await interaction.editReply(
    buildInsiderList(interaction, interaction.user.id, 0, userIds),
  );
}

export async function autocomplete(
  interaction: AutocompleteInteraction,
): Promise<void> {
  if (!isAdministrator(interaction)) {
    await interaction.respond([]);
    return;
  }
  const userIds = await findMatchingUserIds(
    interaction,
    interaction.options.getFocused(),
  );
  await interaction.respond(
    userIds
      .slice(0, 25)
      .map((userId) => ({
        name: `${getMemberLabel(interaction, userId)} - ${userId}`.slice(
          0,
          100,
        ),
        value: userId,
      })),
  );
}
