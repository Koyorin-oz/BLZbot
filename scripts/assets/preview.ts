/**
 * Génère un aperçu PNG de CHAQUE canvas avec de fausses données, dans ./preview/ .
 * Usage : npm run assets:preview
 * Utile pour voir le rendu de tes images (slugs) sans lancer le bot ni Discord.
 */
import fs from "node:fs";
import path from "node:path";
import { RANKS, rankIndexForLevel } from "../../niveau/src/config/ranks";
import { renderGroup } from "../../niveau/src/render/group";
import { renderLevelUp, renderRankUp } from "../../niveau/src/render/announce";
import { renderLeaderboard } from "../../niveau/src/render/leaderboard";
import {
  renderNoelCommon,
  renderNoelQuests,
  renderSleigh,
  DayStatus,
} from "../../niveau/src/render/noel";
import { renderProfile } from "../../niveau/src/render/profile";
import { renderQuests } from "../../niveau/src/render/quests";
import { renderRankMap } from "../../niveau/src/render/rankmap";
import { renderShop } from "../../niveau/src/render/shop";
import { renderCalendar } from "../../niveau/src/render/calendar";

const OUT = path.join(__dirname, "..", "preview");
fs.mkdirSync(OUT, { recursive: true });
const save = (name: string, buf: Buffer): void => {
  fs.writeFileSync(path.join(OUT, `${name}.png`), buf);
  console.log(`✔ preview/${name}.png`);
};

const statuses: DayStatus[] = [
  "success",
  "success",
  "failed",
  "success",
  "open",
  ...Array<DayStatus>(19).fill("future"),
];
const rank = RANKS[4];
const emblem = { key: rank.key, color: rank.color, name: rank.name };

async function main(): Promise<void> {
  save(
    "noel-common-en-cours",
    await renderNoelCommon({
      day: 5,
      days: 24,
      title:
        "100 personnes différentes doivent avoir écrit au moins un message dans le général",
      value: 62,
      goal: 100,
      unit: "personnes",
      mode: "reach",
      status: "open",
      statuses,
      yellow: 3,
    }),
  );
  save(
    "noel-common-limite",
    await renderNoelCommon({
      day: 14,
      days: 24,
      title:
        "Le général doit avoir moins de 5 messages vocaux sur toute la journée",
      value: 3,
      goal: 5,
      unit: "messages vocaux",
      mode: "limit",
      status: "open",
      statuses,
      yellow: 3,
    }),
  );
  save(
    "noel-common-reussie",
    await renderNoelCommon({
      day: 1,
      days: 24,
      title: "Envoyer 500 messages dans le serveur",
      value: 500,
      goal: 500,
      unit: "messages",
      mode: "reach",
      status: "success",
      statuses,
      yellow: 4,
    }),
  );
  save(
    "noel-traineau",
    await renderSleigh({
      yellow: 3,
      days: 24,
      statuses,
      mine: 100,
      projected: 13,
      totalRed: 2410,
    }),
  );
  save(
    "noel-quetes",
    await renderNoelQuests({
      red: 12,
      slots: [
        {
          title: "Envoyer 50 messages",
          progress: 31,
          goal: 50,
          starss: 5000,
          red: 1,
        },
        {
          title: "Rester 30 minutes dans une vocale",
          progress: 8,
          goal: 30,
          starss: 5000,
          red: 1,
        },
        {
          title: "Gagner une partie de mini-jeu contre quelqu’un",
          progress: 0,
          goal: 1,
          starss: 5000,
          red: 1,
        },
      ],
      achievements: [
        "ach-voice30",
        "ach-msg50",
        "ach-minigame",
        "ach-voicemsg3",
        "ach-levelup",
        "ach-image",
      ].map((slug, i) => ({ slug, label: slug, owned: i < 2 })),
    }),
  );
  save(
    "boutique",
    await renderShop(62_000, [
      {
        slug: "icon-boost-xp",
        name: "Boost X2 XP",
        price: 50_000,
        state: "active",
        detail: "Actif encore 42 min",
      },
      {
        slug: "icon-boost-starss",
        name: "Boost X2 starss",
        price: 50_000,
        state: "poor",
        detail: "Il te manque de quoi l’acheter",
      },
    ]),
  );
  save(
    "quetes",
    await renderQuests({
      name: "Roxxor",
      totalPct: 22.7,
      totalDone: 10,
      total: 44,
      rows: [
        {
          rarity: "commune",
          label: "Commune",
          color: "#9CA3AF",
          title: "Envoyer 100 messages",
          progress: 64,
          goal: 100,
          progressText: "64 / 100",
          rewardText: "10 000 starss",
          done: 6,
          total: 9,
        },
        {
          rarity: "rare",
          label: "Rare",
          color: "#3B82F6",
          title: "Faire 12h de vocal",
          progress: 300,
          goal: 720,
          progressText: "5.0 h / 12 h",
          rewardText: "3 000 XP",
          done: 3,
          total: 8,
        },
        {
          rarity: "epique",
          label: "Épique",
          color: "#A855F7",
          title: "Gagner 25 parties de mini-jeu",
          progress: 3,
          goal: 25,
          progressText: "3 / 25",
          rewardText: "150 000 starss",
          done: 1,
          total: 8,
        },
        {
          rarity: "legendaire",
          label: "Légendaire",
          color: "#F59E0B",
          title: "Envoyer 5 000 messages",
          progress: 800,
          goal: 5000,
          progressText: "800 / 5 000",
          rewardText: "10 000 XP",
          done: 0,
          total: 8,
        },
        {
          rarity: "mythique",
          label: "Mythique",
          color: "#EF4444",
          title: null,
          progress: 0,
          goal: 1,
          progressText: "",
          rewardText: "",
          done: 7,
          total: 7,
        },
        {
          rarity: "star",
          label: "Star",
          color: "#FACC15",
          title: "Faire 200h de vocal",
          progress: 1200,
          goal: 12000,
          progressText: "20.0 h / 200 h",
          rewardText: "30 000 XP",
          done: 0,
          total: 4,
        },
      ],
    }),
  );
  save(
    "classement",
    await renderLeaderboard({
      title: "Classement starss",
      accent: "#f1c40f",
      rows: ["Roxxor", "Luna", "Max", "Sam", "Jade", "Noa"].map((n, i) => {
        const level = 40 - i * 4;
        return {
          name: n,
          value: `${(1_200_000 - i * 180_000).toLocaleString("fr-FR")} starss`,
          sub: `niveau ${level} - ${RANKS[rankIndexForLevel(level)].name}`,
          ratio: 1 - i * 0.15,
        };
      }),
    }),
  );
  save(
    "groupe",
    await renderGroup({
      name: "Les Elfes",
      level: 12,
      maxLevel: 50,
      into: 800,
      next: 2000,
      totalTp: 21_300,
      bonusPct: 12,
      members: [
        { name: "Roxxor", tp: 9000, owner: true },
        { name: "Luna", tp: 6200, owner: false },
        { name: "Max", tp: 4100, owner: false },
        { name: "Sam", tp: 2000, owner: false },
      ],
    }),
  );
  save(
    "niveau-superieur",
    await renderLevelUp({
      name: "Roxxor",
      level: 37,
      ratio: 0.6,
      blocked: false,
      rank: emblem,
    }),
  );
  save("nouveau-rang", await renderRankUp({ name: "Roxxor", rank: emblem }));
  const user = {
    id: "1",
    username: "Roxxor",
    xp: 250,
    level: 50,
    rank_index: 4,
    pending_xp: 0,
    starss: 12000,
    tp: 0,
    messages: 1200,
    voice_minutes: 300,
    images: 3,
    minigames_won: 2,
    streak: 12,
    streak_record: 20,
    streak_validated_date: new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Paris",
    }).format(new Date()),
    streak_today_date: null,
    streak_today_messages: 0,
    streak_today_voice: 0,
    xp_boost_until: 0,
    starss_boost_until: 0,
    last_pay_ms: 0,
    last_buy_xp_boost_ms: 0,
    last_buy_starss_boost_ms: 0,
    shown_achievements: "[]",
    created_at: 0,
  };
  save(
    "profil",
    await renderProfile({
      user,
      displayName: "Roxxor",
      avatarUrl: "",
      group: null,
      cards: [],
    }),
  );
  save("carte-des-rangs", await renderRankMap(4));
  save("calendrier", await renderCalendar(5, [1, 2, 3]));
  console.log(`\nAperçus dans ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
