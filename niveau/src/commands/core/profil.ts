// DESTINATION: niveau/src/commands/core/profil.ts
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  Client,
  Guild,
  ModalBuilder,
  ModalSubmitInteraction,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { RANKS, isLastRank, rankMaxLevel } from "../../config/ranks";
import { getGroupInfo, getGroupOfUser } from "../../services/groups";
import {
  evaluateConditions,
  isBlocked,
  promote,
} from "../../services/progression";
import {
  QuestDef,
  RARITIES,
  RARITY_META,
  REROLL_PRICE,
  Rarity,
  getQuestStarssReward,
} from "../../services/quests/definitions";
import {
  getActiveQuests,
  getQuestStats,
  rerollQuest,
} from "../../services/quests/service";
import { CARD_CATALOG, sortCards } from "../../services/cards/catalog";
import {
  getCardCollection,
  setSelectedCards,
} from "../../services/cards/service";
import { getUser } from "../../services/users";
import { renderProfile } from "../../render/profile";
import { renderRankMap } from "../../render/rankmap";
import { renderQuests } from "../../render/quests";
import { renderGroup } from "../../render/group";
import {
  CARD_COLLECTION_PAGE_SIZE,
  drawCardPreview,
  renderCardCollection,
} from "../../render/cards";
import { COLORS, card, fail, row, v2, v2Edit } from "../../ui/containers";
import { userAvatars } from "../../utils/discord";
import { fmt } from "../../utils/time";
import { hexToInt, money } from "../_shared";
import logger = require("../../utils/logger");

const PREFIX = "prof:";

export async function retryDiscordAcknowledgement<T>(
  acknowledge: () => Promise<T>,
): Promise<T> {
  try {
    return await acknowledge();
  } catch (error) {
    const response = error as { name?: unknown; status?: unknown };
    if (response.name !== "HTTPError" || response.status !== 503) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return acknowledge();
  }
}

async function fetchTargetMember(
  guild: Guild | null,
  userId: string,
  refresh = false,
) {
  if (!guild) return null;
  const cachedMember = guild.members.cache.get(userId);
  if (cachedMember && !refresh) return cachedMember;
  try {
    return await guild.members.fetch({ user: userId, force: refresh });
  } catch (error) {
    if ((error as { code?: number }).code === 10007) return null;
    logger.warn(
      `[cards] rôles de ${userId} non vérifiés sur ${guild.name} : ${(error as Error).message}`,
    );
    throw error;
  }
}

export const data = new SlashCommandBuilder()
  .setName("profil")
  .setDescription(
    "Affiche ton profil : rang, niveau, streak, starss, groupe et cartes.",
  )
  .addUserOption((o) =>
    o.setName("membre").setDescription("Le membre dont tu veux voir le profil"),
  );

function profileButtons(
  targetId: string,
  viewerId: string,
  user: ReturnType<typeof getUser>,
) {
  const rows: Array<ActionRowBuilder<ButtonBuilder>> = [
    row(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}quests:${targetId}`)
        .setLabel("Quêtes")
        .setEmoji("📜")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}cards:${targetId}:0:all`)
        .setLabel("Cartes")
        .setEmoji("🃏")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}group:${targetId}`)
        .setLabel("Groupe")
        .setEmoji("👥")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}map:${targetId}`)
        .setLabel("Carte des rangs")
        .setEmoji("🗺️")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`${PREFIX}refresh:${targetId}`)
        .setLabel("Rafraîchir")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
  if (
    targetId === viewerId &&
    user.rank_index > 0 &&
    !isLastRank(user.rank_index)
  ) {
    rows.push(
      row(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}rank:${targetId}`)
          .setLabel(
            isBlocked(user)
              ? `Passer ${RANKS[user.rank_index + 1].name}`
              : "Conditions du prochain rang",
          )
          .setEmoji("⬆️")
          .setStyle(
            isBlocked(user) ? ButtonStyle.Success : ButtonStyle.Secondary,
          ),
      ),
    );
  }
  return rows;
}

export async function profileView(
  client: Client,
  guild: Guild | null,
  targetId: string,
  viewerId: string,
  refreshMember = false,
) {
  const target =
    client.users.cache.get(targetId) ??
    (await client.users.fetch(targetId).catch(() => null));
  const member = await fetchTargetMember(guild, targetId, refreshMember);
  const name =
    member?.displayName ??
    target?.globalName ??
    target?.username ??
    getUser(targetId).username;
  const user = getUser(targetId, name);
  const g = getGroupOfUser(targetId);
  const collection = getCardCollection(
    targetId,
    new Set(member?.roles.cache.keys()),
    viewerId === targetId,
  );
  const cardByKey = new Map(
    collection.cards.map((entry) => [entry.definition.key, entry]),
  );
  const png = await renderProfile({
    user,
    displayName: name,
    avatarUrl: target?.displayAvatarURL({ extension: "png", size: 256 }) ?? "",
    group: g ? (getGroupInfo(g.id) ?? null) : null,
    cards: collection.selected
      .map((key) => cardByKey.get(key))
      .filter((entry): entry is NonNullable<typeof entry> => !!entry),
  });
  return {
    container: card({
      image: "profil.png",
      imageAlt: `Profil de ${name} : niveau ${user.level}, ${fmt(user.starss)} starss.`,
      color: hexToInt(RANKS[user.rank_index].color),
      rows: profileButtons(targetId, viewerId, user),
    }),
    files: [new AttachmentBuilder(png, { name: "profil.png" })],
  };
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  await retryDiscordAcknowledgement(() => interaction.deferReply());
  const target = interaction.options.getUser("membre") ?? interaction.user;
  if (target.bot) {
    await interaction.editReply(
      fail("Les bots n’ont pas de profil.", { ephemeral: false }) as never,
    );
    return;
  }
  const { container, files } = await profileView(
    interaction.client,
    interaction.guild,
    target.id,
    interaction.user.id,
  );
  await interaction.editReply(v2(container, { files }) as never);
}

// ───────────── Vues (boutons) ─────────────

function fmtProgress(def: QuestDef, p: number): string {
  if (def.kind === "voice_total" || def.kind === "voice_session")
    return `${(p / 60).toFixed(1)} h / ${(def.goal / 60).toFixed(0)} h`;
  return `${fmt(Math.min(p, def.goal))} / ${fmt(def.goal)}`;
}
const rewardText = (def: QuestDef): string =>
  getQuestStarssReward(def)
    ? money(getQuestStarssReward(def))
    : `${fmt(def.reward.xp ?? 0)} XP`;

export async function questsView(
  targetId: string,
  name: string,
  canReroll: boolean,
  notice?: string,
) {
  const active = getActiveQuests(targetId);
  const stats = getQuestStats(targetId);
  const rows: Array<ActionRowBuilder<ButtonBuilder>> = [];
  if (canReroll) {
    const list = RARITIES.filter((r) => active[r]);
    for (let i = 0; i < list.length; i += 3) {
      rows.push(
        row(
          ...list.slice(i, i + 3).map((r) =>
            new ButtonBuilder()
              .setCustomId(`${PREFIX}reroll:${targetId}:${r}`)
              .setLabel(
                `Changer ${RARITY_META[r].label} (${fmt(REROLL_PRICE)})`,
              )
              .setStyle(ButtonStyle.Secondary),
          ),
        ),
      );
    }
  }
  rows.push(
    row(
      new ButtonBuilder()
        .setCustomId(`${PREFIX}refresh-quests:${targetId}`)
        .setLabel("Rafraîchir")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const png = await renderQuests({
    name,
    totalPct: stats.totalPct,
    totalDone: RARITIES.reduce((n, r) => n + stats.byRarity[r].done, 0),
    total: RARITIES.reduce((n, r) => n + stats.byRarity[r].total, 0),
    rows: RARITIES.map((r) => {
      const meta = RARITY_META[r];
      const s2 = stats.byRarity[r];
      const a = active[r];
      return {
        rarity: r,
        label: meta.label,
        color: (
          {
            commune: "#9CA3AF",
            rare: "#3B82F6",
            epique: "#A855F7",
            legendaire: "#F59E0B",
            mythique: "#EF4444",
            star: "#FACC15",
          } as Record<string, string>
        )[r],
        title: a?.def.title ?? null,
        progress: a?.progress ?? 0,
        goal: a?.def.goal ?? 1,
        progressText: a ? fmtProgress(a.def, a.progress) : "",
        rewardText: a ? rewardText(a.def) : "",
        done: s2.done,
        total: s2.total,
      };
    }),
  });
  const alt = RARITIES.map(
    (r) =>
      `${RARITY_META[r].label} : ${active[r] ? `${active[r]!.def.title} (${fmtProgress(active[r]!.def, active[r]!.progress)})` : "terminée"}`,
  ).join(" ; ");
  return {
    container: card({
      image: "quetes.png",
      imageAlt: `Quêtes de ${name} — ${stats.totalPct.toFixed(1)} % terminées. ${alt}`,
      description: notice,
      color: COLORS.main,
      rows,
      footer: canReroll
        ? `Changer une quête coûte ${fmt(REROLL_PRICE)} starss et efface sa progression.`
        : undefined,
    }),
    files: [new AttachmentBuilder(png, { name: "quetes.png" })],
  };
}

interface OwnedAchievement {
  key: string;
  title: string;
}

function ownedAchievements(userId: string): OwnedAchievement[] {
  return getCardCollection(userId)
    .cards.filter((entry) => entry.owned)
    .map((entry) => ({
      key: entry.definition.key,
      title: entry.definition.title,
    }));
}

export function achievementsView(
  targetId: string,
  name: string,
  editable: boolean,
  notice?: string,
) {
  const owned = ownedAchievements(targetId);
  const user = getUser(targetId);
  let shown: string[] = [];
  try {
    shown = JSON.parse(user.shown_achievements) as string[];
  } catch {
    /* ignore */
  }
  const rows: Array<ActionRowBuilder<StringSelectMenuBuilder>> = [];
  if (editable && owned.length) {
    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`${PREFIX}pick:${targetId}`)
          .setPlaceholder("Choisis jusqu’à 3 succès à afficher sur ton profil")
          .setMinValues(0)
          .setMaxValues(Math.min(3, Math.min(owned.length, 25)))
          .addOptions(
            owned
              .slice(0, 25)
              .map((a) => ({
                label: a.title.slice(0, 100),
                value: a.key,
                default: shown.includes(a.key),
              })),
          ),
      ),
    );
  }
  return card({
    title: `🏅 Succès de ${name}`,
    description: `${notice ? `${notice}\n\n` : ""}${
      owned.length
        ? owned
            .slice(0, 20)
            .map((a) => `• ${a.title}${shown.includes(a.key) ? " ⭐" : ""}`)
            .join("\n") +
          (owned.length > 20 ? `\n… et ${owned.length - 20} autres` : "")
        : "Aucun succès pour le moment. Termine des quêtes pour en débloquer !"
    }`,
    color: COLORS.warn,
    footer: `${owned.length} succès - ⭐ = affiché sur le profil`,
    rows: rows as never,
  });
}

type CardFilter = "all" | "owned";

async function getCurrentRoleIds(
  guild: Guild | null,
  userId: string,
  refresh = false,
): Promise<Set<string>> {
  if (!guild) return new Set();
  const member = await fetchTargetMember(guild, userId, refresh);
  return new Set(member?.roles.cache.keys());
}

export async function cardCollectionView(
  guild: Guild | null,
  targetId: string,
  name: string,
  editable: boolean,
  page = 0,
  filter: CardFilter = "all",
  refreshRoles = false,
) {
  const collection = getCardCollection(
    targetId,
    await getCurrentRoleIds(guild, targetId, refreshRoles),
    editable,
  );
  const statusByKey = new Map(
    collection.cards.map((entry) => [entry.definition.key, entry]),
  );
  const allCards = sortCards(CARD_CATALOG).map(
    (definition) => statusByKey.get(definition.key)!,
  );
  const available =
    filter === "owned" ? allCards.filter((entry) => entry.owned) : allCards;
  const pageCount = Math.max(
    1,
    Math.ceil(available.length / CARD_COLLECTION_PAGE_SIZE),
  );
  const currentPage = Math.max(0, Math.min(page, pageCount - 1));
  const pageCards = available.slice(
    currentPage * CARD_COLLECTION_PAGE_SIZE,
    (currentPage + 1) * CARD_COLLECTION_PAGE_SIZE,
  );
  const ownedCount = collection.cards.filter((entry) => entry.owned).length;
  const pageOwned = pageCards.filter((entry) => entry.owned);
  const pageOwnedKeys = new Set(pageOwned.map((entry) => entry.definition.key));
  const selectedOutsidePage = collection.selected.filter(
    (key) => !pageOwnedKeys.has(key),
  ).length;
  const remainingSlots = Math.max(0, 3 - selectedOutsidePage);
  const rows: Array<
    ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>
  > = [];

  const pageSelectionLimit = Math.min(pageOwned.length, remainingSlots);
  if (editable) {
    const cardPicker = new StringSelectMenuBuilder().setCustomId(
      `${PREFIX}card-pick:${targetId}:${currentPage}:${filter}`,
    );
    if (pageSelectionLimit > 0) {
      cardPicker
        .setPlaceholder(
          `Choisis jusqu’à ${pageSelectionLimit} carte${pageSelectionLimit > 1 ? "s" : ""} sur cette page`,
        )
        .setMinValues(0)
        .setMaxValues(pageSelectionLimit)
        .addOptions(
          pageOwned.map((entry) => ({
            label: entry.definition.title.slice(0, 100),
            value: entry.definition.key,
            default: collection.selected.includes(entry.definition.key),
          })),
        );
    } else {
      cardPicker
        .setPlaceholder(
          pageOwned.length
            ? "Aucune place disponible"
            : "Aucune carte sur cette page",
        )
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions({ label: "RANDOM", value: "RANDOM" })
        .setDisabled(true);
    }
    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(cardPicker),
    );
  }

  rows.push(
    row(
      new ButtonBuilder()
        .setCustomId(
          `${PREFIX}cards-page:${targetId}:${Math.max(0, currentPage - 1)}:${filter}:prev`,
        )
        .setLabel("◀")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(currentPage === 0),
      new ButtonBuilder()
        .setCustomId(
          `${PREFIX}cards-filter:${targetId}:0:${filter === "all" ? "owned" : "all"}`,
        )
        .setLabel(
          filter === "all" ? "Afficher : Toutes" : "Afficher : Récupérées",
        )
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(
          `${PREFIX}cards-page:${targetId}:${Math.min(pageCount - 1, currentPage + 1)}:${filter}:next`,
        )
        .setLabel("▶")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(currentPage >= pageCount - 1),
      new ButtonBuilder()
        .setCustomId(
          `${PREFIX}cards-refresh:${targetId}:${currentPage}:${filter}`,
        )
        .setLabel("Rafraîchir")
        .setEmoji("🔄")
        .setStyle(ButtonStyle.Secondary),
    ),
  );
  const summaryButtons = [
    new ButtonBuilder()
      .setCustomId(`${PREFIX}cards-count:${targetId}:${filter}`)
      .setLabel(`${ownedCount}/${collection.cards.length} cartes`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}cards-jump:${targetId}:${currentPage}:${filter}`)
      .setLabel(`Page ${currentPage + 1}/${pageCount}`)
      .setStyle(ButtonStyle.Secondary),
  ];
  const clearButtonTitle =
    collection.selected.length === 0
      ? "Aucune carte sélectionnée"
      : `Retirer ${collection.selected.length} carte${collection.selected.length > 1 ? "s" : ""} sélectionnée${collection.selected.length > 1 ? "s" : ""}`;
  if (editable) {
    summaryButtons.push(
      new ButtonBuilder()
        .setCustomId(
          `${PREFIX}cards-clear:${targetId}:${currentPage}:${filter}`,
        )
        .setLabel(clearButtonTitle)
        .setStyle(
          collection.selected.length === 0
            ? ButtonStyle.Secondary
            : ButtonStyle.Danger,
        )
        .setDisabled(collection.selected.length === 0),
    );
  }
  rows.push(row(...summaryButtons));

  let description = editable
    ? filter === "owned"
      ? "Toutes tes cartes récupérées"
      : "Toutes tes cartes du catalogue"
    : filter === "owned"
      ? `Toutes les cartes récupérées de ${name}`
      : `Toutes les cartes du catalogue de ${name}`;
  if (editable && remainingSlots === 0)
    description +=
      "\n\nTes 3 emplacements sont utilisés sur d’autres pages. Retire-en une pour en choisir une ici.";

  const png = await renderCardCollection(pageCards, allCards);

  const containerTitle = editable ? "Tes cartes" : `Cartes de ${name}`;
  return {
    container: card({
      title: containerTitle,
      description,
      image: "cartes.png",
      imageAlt: `Page ${currentPage + 1} sur ${pageCount}, ${pageCards.length} cartes affichées. ${ownedCount} cartes récupérées sur ${collection.cards.length}.`,
      color: COLORS.main,
      rows: rows as never,
    }),
    files: [new AttachmentBuilder(png, { name: "cartes.png" })],
  };
}

export function rankView(userId: string) {
  const user = getUser(userId);
  if (user.rank_index === 0) {
    return card({
      title: "🪨 Sans rang",
      description:
        user.level < 5
          ? `Tu es sans rang jusqu’au niveau 4. Le rang **Bronze** et son rôle seront attribués automatiquement au niveau 5.`
          : "Le rang Bronze sera attribué automatiquement au niveau 5.",
      color: hexToInt(RANKS[0].color),
    });
  }
  if (isLastRank(user.rank_index)) {
    return card({
      title: "⭐ Rang STAR",
      description:
        "Tu as atteint le rang maximum. Les niveaux continuent sans limite (30 000 XP par niveau).",
      color: COLORS.warn,
    });
  }
  const cond = RANKS[user.rank_index].exit!;
  const lines = evaluateConditions(user, cond, getQuestStats(userId));
  const blocked = isBlocked(user);
  const next = RANKS[user.rank_index + 1];
  const purchaseLabel =
    user.starss >= cond.starss
      ? `Acheter ${next.name} (Il vous restera ${money(user.starss - cond.starss)})`
      : `Acheter ${next.name} (${money(cond.starss)})`;
  return card({
    title: `⬆️ Passage ${RANKS[user.rank_index].name} → ${next.name}`,
    description:
      (blocked
        ? "**Tu as atteint le palier.** Remplis les conditions puis passe au rang suivant. Tant que tu es bloqué, tes messages et ton vocal ne rapportent plus d’XP (les récompenses sont mises de côté)."
        : `Atteins d’abord le **niveau ${rankMaxLevel(user.rank_index)}** (niveau actuel : ${user.level}).`) +
      `\n\n💸 Le passage est payant : **${money(cond.starss)} starss** seront débités si tu confirmes.` +
      `\n\n${lines.map((l) => `${l.ok ? "✅" : "❌"} ${l.label} : **${l.current}** / ${l.required}`).join("\n")}` +
      (user.pending_xp
        ? `\n\n💤 XP en attente : **${fmt(user.pending_xp)}** (créditée au passage de rang)`
        : ""),
    color: blocked ? COLORS.ok : COLORS.main,
    rows: [
      row(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}promote:${userId}`)
          .setLabel(purchaseLabel)
          .setEmoji("⬆️")
          .setStyle(ButtonStyle.Success)
          .setDisabled(!blocked || lines.some((l) => !l.ok)),
      ),
    ] as never,
  });
}

export async function groupViewFor(
  client: import("discord.js").Client,
  targetId: string,
) {
  const g = getGroupOfUser(targetId);
  if (!g)
    return {
      container: card({
        description: "👥 Ce joueur n’est dans aucun groupe.",
        color: COLORS.grey,
      }),
      files: undefined,
    };
  const info = getGroupInfo(g.id)!;
  const avatars = await userAvatars(
    client,
    info.members.map((m) => m.user_id),
  );
  const png = await renderGroup({
    name: info.name,
    level: info.level,
    maxLevel: 50,
    into: info.into,
    next: info.next,
    totalTp: info.totalTp,
    bonusPct: info.level,
    members: info.members.map((m) => ({
      name: m.username,
      tp: m.tp,
      owner: m.user_id === info.owner_id,
      avatarUrl: avatars.get(m.user_id),
    })),
  });
  return {
    container: card({
      image: "groupe.png",
      color: COLORS.group,
      imageAlt: `Groupe ${info.name}, niveau ${info.level}, ${fmt(info.totalTp)} TP. Membres : ${info.members.map((m) => `${m.username} (${fmt(m.tp)} TP)`).join(", ")}`,
      footer: info.members.map((m) => `<@${m.user_id}>`).join(" - "),
    }),
    files: [new AttachmentBuilder(png, { name: "groupe.png" })],
  };
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(
  interaction:
    | ButtonInteraction
    | StringSelectMenuInteraction
    | ModalSubmitInteraction,
): Promise<void> {
  const [, action, targetId, extra, extra2, extra3] =
    interaction.customId.split(":");
  const self = interaction.user.id === targetId;
  const cachedUser = interaction.client.users.cache.get(targetId);
  const name =
    interaction.guild?.members.cache.get(targetId)?.displayName ??
    cachedUser?.globalName ??
    cachedUser?.username ??
    "Joueur";
  const eph = { ephemeral: true } as const;

  if (interaction.isButton() && action === "card-toggle") {
    if (!self) {
      await interaction.reply(
        fail("Ce menu ne t’appartient pas.", eph) as never,
      );
      return;
    }
    let key: string;
    try {
      key = decodeURIComponent(extra3 ?? "");
    } catch {
      await interaction.reply(
        fail("Cette carte n’est plus disponible.", eph) as never,
      );
      return;
    }
    await retryDiscordAcknowledgement(() => interaction.deferUpdate());
    const page = Math.max(0, Number.parseInt(extra ?? "0", 10) || 0);
    const filter: CardFilter = extra2 === "owned" ? "owned" : "all";
    const collection = getCardCollection(
      targetId,
      await getCurrentRoleIds(interaction.guild, targetId),
      true,
    );
    const statusByKey = new Map(
      collection.cards.map((entry) => [entry.definition.key, entry]),
    );
    const available = sortCards(CARD_CATALOG)
      .map((definition) => statusByKey.get(definition.key)!)
      .filter((entry) => (filter === "owned" ? entry.owned : true));
    const pageCount = Math.max(
      1,
      Math.ceil(available.length / CARD_COLLECTION_PAGE_SIZE),
    );
    const currentPage = Math.min(page, pageCount - 1);
    const visibleKeys = new Set(
      available
        .slice(
          currentPage * CARD_COLLECTION_PAGE_SIZE,
          (currentPage + 1) * CARD_COLLECTION_PAGE_SIZE,
        )
        .filter((entry) => entry.owned)
        .map((entry) => entry.definition.key),
    );
    if (!visibleKeys.has(key)) {
      await interaction.followUp(
        fail(
          "Cette carte n’est plus récupérée sur cette page. Actualise la collection.",
          eph,
        ) as never,
      );
      return;
    }
    const selected = collection.selected.includes(key)
      ? collection.selected.filter((selectedKey) => selectedKey !== key)
      : collection.selected.length < 3
        ? [...collection.selected, key]
        : null;
    if (!selected) {
      await interaction.followUp(
        fail(
          "Tu peux afficher au maximum 3 cartes. Retire-en une avant d’en ajouter une autre.",
          eph,
        ) as never,
      );
      return;
    }
    setSelectedCards(targetId, selected);
    const { container, files } = await cardCollectionView(
      interaction.guild,
      targetId,
      name,
      true,
      currentPage,
      filter,
    );
    await interaction.editReply(v2Edit(container, { files }) as never);
    return;
  }

  if (interaction.isStringSelectMenu() && action === "card-pick") {
    if (!self) {
      await interaction.reply(
        fail("Ce menu ne t’appartient pas.", eph) as never,
      );
      return;
    }
    await retryDiscordAcknowledgement(() => interaction.deferUpdate());
    const page = Math.max(0, Number.parseInt(extra ?? "0", 10) || 0);
    const filter: CardFilter = extra2 === "owned" ? "owned" : "all";
    const collection = getCardCollection(
      targetId,
      await getCurrentRoleIds(interaction.guild, targetId),
      true,
    );
    const statusByKey = new Map(
      collection.cards.map((entry) => [entry.definition.key, entry]),
    );
    const visible = sortCards(CARD_CATALOG)
      .map((definition) => statusByKey.get(definition.key)!)
      .filter((entry) => (filter === "owned" ? entry.owned : true))
      .slice(
        page * CARD_COLLECTION_PAGE_SIZE,
        (page + 1) * CARD_COLLECTION_PAGE_SIZE,
      )
      .filter((entry) => entry.owned);
    const pageKeys = new Set(visible.map((entry) => entry.definition.key));
    const kept = collection.selected.filter((key) => !pageKeys.has(key));
    const picked = interaction.values.filter((key) => pageKeys.has(key));
    if (kept.length + picked.length > 3) {
      await interaction.followUp(
        fail(
          "Tu peux afficher au maximum 3 cartes. Retire-en une sur une autre page pour continuer.",
          eph,
        ) as never,
      );
      return;
    }
    setSelectedCards(targetId, [...kept, ...picked]);
    const { container, files } = await cardCollectionView(
      interaction.guild,
      targetId,
      name,
      true,
      page,
      filter,
    );
    await interaction.editReply(v2Edit(container, { files }) as never);
    return;
  }
  if (interaction.isModalSubmit() && action === "cards-page-modal") {
    const pageValue = interaction.fields.getTextInputValue("page").trim();
    const requestedPage = Number(pageValue);
    if (!pageValue || !Number.isInteger(requestedPage)) {
      await interaction.reply(
        fail("Indique un numéro de page valide.", eph) as never,
      );
      return;
    }
    await retryDiscordAcknowledgement(() => interaction.deferUpdate());
    const filter: CardFilter = extra === "owned" ? "owned" : "all";
    const { container, files } = await cardCollectionView(
      interaction.guild,
      targetId,
      name,
      self,
      requestedPage - 1,
      filter,
    );
    await interaction.editReply(v2Edit(container, { files }) as never);
    return;
  }
  if (!interaction.isButton()) return;

  switch (action) {
    case "refresh": {
      if (!self) {
        await interaction.reply(
          fail("Ce menu ne t’appartient pas.", eph) as never,
        );
        return;
      }
      await retryDiscordAcknowledgement(() => interaction.deferUpdate());
      const { container, files } = await profileView(
        interaction.client,
        interaction.guild,
        targetId,
        interaction.user.id,
        true,
      );
      await interaction.editReply(v2Edit(container, { files }) as never);
      return;
    }
    case "quests": {
      await retryDiscordAcknowledgement(() =>
        interaction.deferReply({ flags: 64 }),
      );
      const { container, files } = await questsView(targetId, name, self);
      await interaction.editReply(v2(container, { files }) as never);
      return;
    }
    case "refresh-quests": {
      await retryDiscordAcknowledgement(() => interaction.deferUpdate());
      const { container, files } = await questsView(targetId, name, self);
      await interaction.editReply(v2Edit(container, { files }) as never);
      return;
    }
    case "cards":
    case "ach": {
      await retryDiscordAcknowledgement(() =>
        interaction.deferReply({ flags: 64 }),
      );
      const { container, files } = await cardCollectionView(
        interaction.guild,
        targetId,
        name,
        self,
      );
      await interaction.editReply(v2(container, { files }) as never);
      return;
    }
    case "cards-clear": {
      if (!self) {
        await interaction.reply(
          fail("Ce menu ne t’appartient pas.", eph) as never,
        );
        return;
      }
      await retryDiscordAcknowledgement(() => interaction.deferUpdate());
      setSelectedCards(targetId, []);
      const page = Math.max(0, Number.parseInt(extra ?? "0", 10) || 0);
      const filter: CardFilter = extra2 === "owned" ? "owned" : "all";
      const { container, files } = await cardCollectionView(
        interaction.guild,
        targetId,
        name,
        true,
        page,
        filter,
      );
      await interaction.editReply(v2Edit(container, { files }) as never);
      return;
    }
    case "cards-page":
    case "cards-filter":
    case "cards-refresh": {
      await retryDiscordAcknowledgement(() => interaction.deferUpdate());
      const page =
        action === "cards-filter"
          ? 0
          : Math.max(0, Number.parseInt(extra ?? "0", 10) || 0);
      const filter: CardFilter = extra2 === "owned" ? "owned" : "all";
      const { container, files } = await cardCollectionView(
        interaction.guild,
        targetId,
        name,
        self,
        page,
        filter,
        action === "cards-refresh",
      );
      await interaction.editReply(v2Edit(container, { files }) as never);
      return;
    }
    case "cards-jump": {
      const currentPage = Math.max(0, Number.parseInt(extra ?? "0", 10) || 0);
      await retryDiscordAcknowledgement(() =>
        interaction.showModal(
          new ModalBuilder()
            .setCustomId(
              `${PREFIX}cards-page-modal:${targetId}:${extra2 === "owned" ? "owned" : "all"}`,
            )
            .setTitle("Aller à une page")
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(
                new TextInputBuilder()
                  .setCustomId("page")
                  .setLabel("Numéro de page")
                  .setStyle(TextInputStyle.Short)
                  .setMinLength(1)
                  .setMaxLength(16)
                  .setValue(String(currentPage + 1))
                  .setRequired(true),
              ),
            ),
        ),
      );
      return;
    }
    case "pick": {
      await interaction.reply(
        fail(
          "La collection a changé. Ouvre le bouton Cartes depuis le profil.",
          eph,
        ) as never,
      );
      return;
    }
    case "group": {
      await retryDiscordAcknowledgement(() =>
        interaction.deferReply({ flags: 64 }),
      );
      const { container, files } = await groupViewFor(
        interaction.client,
        targetId,
      );
      await interaction.editReply(v2(container, { files }) as never);
      return;
    }
    case "map": {
      await retryDiscordAcknowledgement(() =>
        interaction.deferReply({ flags: 64 }),
      );
      const png = await renderRankMap(getUser(interaction.user.id).rank_index);
      await interaction.editReply(
        v2(
          card({
            title: "🗺️ Carte des rangs",
            image: "rangs.png",
            imageAlt:
              "Carte de tous les rangs, niveaux et conditions de passage",
            color: COLORS.main,
          }),
          { files: [new AttachmentBuilder(png, { name: "rangs.png" })] },
        ) as never,
      );
      return;
    }
    case "rank":
      await interaction.reply(v2(rankView(interaction.user.id), eph) as never);
      return;
    case "promote": {
      if (!self) {
        await interaction.reply(
          fail("Ce bouton ne t’appartient pas.") as never,
        );
        return;
      }
      const res = promote(targetId, getQuestStats(targetId));
      if (!res.ok) {
        await interaction.update(v2Edit(rankView(targetId)) as never);
        return;
      }
      await interaction.update(
        v2Edit(
          card({
            title: `🏆 Rang ${RANKS[res.rankIndex].name} atteint !`,
            description: `Tu passes **niveau ${res.level}**.\n💸 **${money(res.starssPaid)} starss** ont été débités.${res.appliedPending ? `\n💤 ${fmt(res.appliedPending)} XP mises de côté ont été créditées.` : ""}`,
            color: COLORS.ok,
          }),
        ) as never,
      );
      return;
    }
    case "reroll": {
      if (!self) {
        await interaction.reply(
          fail("Ce bouton ne t’appartient pas.") as never,
        );
        return;
      }
      const r = rerollQuest(targetId, extra as Rarity);
      if (!r.ok) {
        const msg =
          r.reason === "funds"
            ? `Il te faut **${money(REROLL_PRICE)}** pour changer de quête.`
            : r.reason === "none"
              ? "Aucune autre quête disponible dans cette rareté."
              : "Aucune quête active.";
        await interaction.reply(fail(msg) as never);
        return;
      }
      await retryDiscordAcknowledgement(() => interaction.deferUpdate());
      const { container, files } = await questsView(
        targetId,
        name,
        true,
        `🔁 Nouvelle quête : **${r.def.title}**`,
      );
      await interaction.editReply(v2Edit(container, { files }) as never);
      return;
    }
  }
}
