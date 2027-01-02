import {
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  SlashCommandBuilder,
} from "discord.js";
import db from "../../database/database";
import { RANKS } from "../../config/ranks";
import { topGroups } from "../../services/groups";
import { QUESTS } from "../../services/quests/definitions";
import { LeaderRowInput, renderLeaderboard } from "../../render/leaderboard";
import { COLORS, card, fail, row, v2, v2Edit } from "../../ui/containers";
import { userAvatars } from "../../utils/discord";
import { fmt } from "../../utils/time";

const PREFIX = "leaderboard:";
const PAGE_SIZE = 5;

export const data = new SlashCommandBuilder()
  .setName("classement")
  .setDescription("Classements du serveur.")
  .addStringOption((o) =>
    o
      .setName("type")
      .setDescription("Quel classement ?")
      .setRequired(true)
      .addChoices(
        { name: "Starss", value: "starss" },
        { name: "Progression (niveaux & rangs)", value: "progression" },
        { name: "Groupes", value: "groupes" },
        { name: "Quêtes", value: "quetes" },
      ),
  );

type LeaderboardType = "starss" | "progression" | "groupes" | "quetes";
interface Entry {
  id?: string;
  name: string;
  value: string;
  sub?: string;
  weight: number;
}
interface LeaderboardPage {
  title: string;
  accent: string;
  entries: Entry[];
  maxWeight: number;
  page: number;
  totalPages: number;
}

function isLeaderboardType(type: string): type is LeaderboardType {
  return (
    type === "starss" ||
    type === "progression" ||
    type === "groupes" ||
    type === "quetes"
  );
}

function pageBounds(
  total: number,
  requestedPage: number,
): { page: number; totalPages: number; offset: number } {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Number.isFinite(requestedPage)
    ? Math.max(0, Math.trunc(requestedPage))
    : 0;
  const page = Math.min(safePage, totalPages - 1);
  return { page, totalPages, offset: page * PAGE_SIZE };
}

function loadLeaderboardPage(
  type: LeaderboardType,
  requestedPage: number,
): LeaderboardPage {
  let title: string;
  let accent: string;
  let entries: Entry[];
  let total: number;
  let maxWeight: number;

  if (type === "starss") {
    title = "Classement starss";
    accent = "#f1c40f";
    const stats = db
      .prepare(
        "SELECT COUNT(*) AS count, COALESCE(MAX(starss), 0) AS maxWeight FROM users WHERE starss > 0",
      )
      .get() as { count: number; maxWeight: number };
    total = stats.count;
    maxWeight = stats.maxWeight;
    const { page, totalPages, offset } = pageBounds(total, requestedPage);
    const rows = db
      .prepare(
        "SELECT id, username, starss FROM users WHERE starss > 0 ORDER BY starss DESC, id ASC LIMIT ? OFFSET ?",
      )
      .all(PAGE_SIZE, offset) as Array<{
      id: string;
      username: string;
      starss: number;
    }>;
    entries = rows.map((r) => ({
      id: r.id,
      name: r.username,
      value: `${fmt(r.starss)} starss`,
      weight: r.starss,
    }));
    return { title, accent, entries, maxWeight, page, totalPages };
  }

  if (type === "progression") {
    title = "Classement progression";
    accent = "#5865f2";
    const stats = db
      .prepare(
        "SELECT COUNT(*) AS count, COALESCE(MAX(level), 0) AS maxWeight FROM users WHERE level > 0",
      )
      .get() as { count: number; maxWeight: number };
    total = stats.count;
    maxWeight = stats.maxWeight;
    const { page, totalPages, offset } = pageBounds(total, requestedPage);
    const rows = db
      .prepare(
        "SELECT id, username, level, rank_index, xp FROM users WHERE level > 0 ORDER BY level DESC, xp DESC, id ASC LIMIT ? OFFSET ?",
      )
      .all(PAGE_SIZE, offset) as Array<{
      id: string;
      username: string;
      level: number;
      rank_index: number;
      xp: number;
    }>;
    entries = rows.map((r) => ({
      id: r.id,
      name: r.username,
      value: `Niv. ${r.level}`,
      sub: RANKS[r.rank_index].name,
      weight: r.level,
    }));
    return { title, accent, entries, maxWeight, page, totalPages };
  }

  if (type === "groupes") {
    title = "Classement des groupes";
    accent = "#3ba7a0";
    total = (
      db.prepare("SELECT COUNT(*) AS count FROM groups_").get() as {
        count: number;
      }
    ).count;
    const first = topGroups(1)[0];
    maxWeight = first ? first.level * 1_000_000 + first.totalTp : 0;
    const { page, totalPages, offset } = pageBounds(total, requestedPage);
    entries = topGroups(PAGE_SIZE, offset).map((g) => ({
      name: g.name,
      value: `Niv. ${g.level}`,
      sub: `${fmt(g.totalTp)} TP - ${g.members.length}/4 membres`,
      weight: g.level * 1_000_000 + g.totalTp,
    }));
    return { title, accent, entries, maxWeight, page, totalPages };
  }

  title = "Classement quêtes";
  accent = "#a855f7";
  const stats = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(MAX(c), 0) AS maxWeight
         FROM (SELECT user_id, COUNT(*) AS c FROM quest_done GROUP BY user_id)`,
    )
    .get() as { count: number; maxWeight: number };
  total = stats.count;
  maxWeight = stats.maxWeight;
  const { page, totalPages, offset } = pageBounds(total, requestedPage);
  const rows = db
    .prepare(
      `SELECT d.user_id AS id, u.username AS username, COUNT(*) AS c
         FROM quest_done d LEFT JOIN users u ON u.id = d.user_id
         GROUP BY d.user_id ORDER BY c DESC, d.user_id ASC LIMIT ? OFFSET ?`,
    )
    .all(PAGE_SIZE, offset) as Array<{
    id: string;
    username: string | null;
    c: number;
  }>;
  entries = rows.map((r) => ({
    id: r.id,
    name: r.username ?? "Joueur",
    value: `${((r.c / QUESTS.length) * 100).toFixed(1)} %`,
    sub: `${r.c}/${QUESTS.length} quêtes`,
    weight: r.c,
  }));
  return { title, accent, entries, maxWeight, page, totalPages };
}

async function leaderboardView(
  client: ChatInputCommandInteraction["client"],
  type: LeaderboardType,
  requestedPage: number,
  buttonOwnerId: string,
) {
  const result = loadLeaderboardPage(type, requestedPage);
  const avatars = await userAvatars(
    client,
    result.entries.flatMap((e) => (e.id ? [e.id] : [])),
  );
  const max = Math.max(1, result.maxWeight);
  const rows: LeaderRowInput[] = result.entries.map((e, i) => ({
    position: result.page * PAGE_SIZE + i + 1,
    name: e.name,
    value: e.value,
    sub: e.sub,
    ratio: e.weight / max,
    avatarUrl: e.id ? avatars.get(e.id) : null,
  }));
  const png = await renderLeaderboard({
    title: result.title,
    accent: result.accent,
    rows,
  });
  const previousPage = Math.max(0, result.page - 1);
  const nextPage = Math.min(result.totalPages - 1, result.page + 1);
  const navigation = row(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}before:${buttonOwnerId}:${type}:${previousPage}`)
      .setLabel("Avant")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(result.page === 0),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}after:${buttonOwnerId}:${type}:${nextPage}`)
      .setLabel("Après")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(result.page === result.totalPages - 1),
  );
  return {
    container: card({
      image: "classement.png",
      imageAlt: `${result.title}, page ${result.page + 1} sur ${result.totalPages} : ${result.entries.map((e, i) => `${result.page * PAGE_SIZE + i + 1}. ${e.name} ${e.value}`).join(" ; ") || "personne pour le moment"}`,
      color: COLORS.main,
      footer: `Page **${result.page + 1}**/${result.totalPages}`,
      rows: [navigation],
    }),
    files: [new AttachmentBuilder(png, { name: "classement.png" })],
  };
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  await interaction.deferReply();
  const option = interaction.options.getString("type", true);
  if (!isLeaderboardType(option)) {
    throw new Error(`Type de classement invalide : ${option}`);
  }
  const { container, files } = await leaderboardView(
    interaction.client,
    option,
    0,
    interaction.user.id,
  );
  await interaction.editReply(v2(container, { files }) as never);
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(
  interaction: ButtonInteraction,
): Promise<void> {
  const [, action, ownerId, type, pageText] = interaction.customId.split(":");
  const page = Number(pageText);
  const typeValue = type ?? "";
  if (
    (action !== "before" && action !== "after") ||
    !/^\d{17,20}$/.test(ownerId ?? "") ||
    !isLeaderboardType(typeValue) ||
    !Number.isInteger(page) ||
    page < 0
  ) {
    await interaction.reply(
      fail("Ce bouton de classement n’est plus valide.") as never,
    );
    return;
  }

  const isOwner = interaction.user.id === ownerId;
  if (isOwner) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: 64 });

  const { container, files } = await leaderboardView(
    interaction.client,
    typeValue,
    page,
    isOwner ? ownerId : interaction.user.id,
  );
  await interaction.editReply(v2Edit(container, { files }) as never);
}
