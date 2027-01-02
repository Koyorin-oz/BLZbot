// DESTINATION: niveau/src/render/announce.ts
import { createCanvas } from "canvas";
import { ensureFonts, drawRankEmblem, EmblemRank } from "./common";
import {
  PALETTE,
  drawAvatar,
  drawBackground,
  drawProgressBar,
  fetchAvatar,
  text,
} from "./theme";

export interface AnnounceInput {
  name: string;
  avatarUrl?: string | null;
  rank: EmblemRank;
}

/** Bandeau « niveau supérieur ». */
export async function renderLevelUp(
  d: AnnounceInput & { level: number; ratio: number; blocked: boolean },
): Promise<Buffer> {
  ensureFonts();
  const W = 900,
    H = 260;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  await drawBackground(ctx, W, H, "bg-profile", ["#54151a", "#260b12"], 0.45);
  ctx.fillStyle = d.rank.color;
  ctx.fillRect(0, 0, W, 6);
  drawAvatar(ctx, await fetchAvatar(d.avatarUrl), 120, 130, 70, d.rank.color);
  text(ctx, "NIVEAU SUPÉRIEUR", 230, 78, {
    size: 18,
    bold: true,
    color: PALETTE.muted,
  });
  text(ctx, d.name, 230, 120, { size: 36, title: true, maxWidth: 440 });
  text(ctx, `Niveau ${d.level}`, 230, 170, {
    size: 44,
    title: true,
    color: d.rank.color,
  });
  drawProgressBar(ctx, {
    x: 230,
    y: 192,
    w: 440,
    h: 22,
    ratio: d.blocked ? 1 : d.ratio,
    from: d.rank.color,
    to: "#ffffff",
    glow: true,
  });
  text(
    ctx,
    d.blocked ? "Palier atteint" : `${Math.round(d.ratio * 100)} %`,
    450,
    209,
    { size: 14, bold: true, align: "center", color: "#10131c" },
  );
  await drawRankEmblem(ctx, 770, 118, 120, d.rank);
  text(ctx, d.rank.name, 770, 218, {
    size: 24,
    title: true,
    align: "center",
    color: d.rank.color,
  });
  return canvas.toBuffer("image/png");
}

/** Bandeau « nouveau rang ». */
export async function renderRankUp(d: AnnounceInput): Promise<Buffer> {
  ensureFonts();
  const W = 900,
    H = 300;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  await drawBackground(ctx, W, H, "bg-profile", ["#54151a", "#260b12"], 0.45);
  const glow = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 360);
  glow.addColorStop(0, `${d.rank.color}55`);
  glow.addColorStop(1, "#00000000");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  drawAvatar(ctx, await fetchAvatar(d.avatarUrl), 120, 150, 64, d.rank.color);
  text(ctx, "NOUVEAU RANG", 230, 92, {
    size: 20,
    bold: true,
    color: PALETTE.muted,
  });
  text(ctx, d.name, 230, 140, { size: 38, title: true, maxWidth: 420 });
  text(ctx, d.rank.name.toUpperCase(), 230, 200, {
    size: 58,
    title: true,
    color: d.rank.color,
    maxWidth: 440,
  });
  await drawRankEmblem(ctx, 760, 140, 190, d.rank);
  return canvas.toBuffer("image/png");
}

/** Bandeau de validation d'une streak. */
export async function renderStreak(
  d: AnnounceInput & { streak: number; reward: number },
): Promise<Buffer> {
  ensureFonts();
  const W = 900,
    H = 260;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  await drawBackground(ctx, W, H, "bg-profile", ["#54151a", "#260b12"], 0.45);
  ctx.fillStyle = d.rank.color;
  ctx.fillRect(0, 0, W, 6);
  drawAvatar(ctx, await fetchAvatar(d.avatarUrl), 120, 130, 70, d.rank.color);
  text(ctx, "STREAK VALIDÉE", 230, 78, {
    size: 18,
    bold: true,
    color: PALETTE.muted,
  });
  text(ctx, d.name, 230, 120, { size: 36, title: true, maxWidth: 440 });
  ctx.save();
  ctx.shadowColor = "#FFD700";
  ctx.shadowBlur = 14;
  text(ctx, `${d.streak} jour${d.streak > 1 ? "s" : ""}`, 230, 170, {
    size: 44,
    title: true,
    color: "#FFD700",
    maxWidth: 440,
  });
  ctx.restore();
  if (d.reward > 0)
    text(ctx, `+${d.reward.toLocaleString("fr-FR")} starss`, 230, 218, {
      size: 18,
      bold: true,
      color: PALETTE.ink,
    });
  await drawRankEmblem(ctx, 770, 118, 120, d.rank);
  text(ctx, d.rank.name, 770, 218, {
    size: 24,
    title: true,
    align: "center",
    color: d.rank.color,
  });
  return canvas.toBuffer("image/png");
}

/** Bandeau de quête terminée. */
export async function renderQuestComplete(
  d: AnnounceInput & {
    title: string;
    rarityLabel: string;
    rarityColor: string;
    starss?: number;
    xp?: number;
  },
): Promise<Buffer> {
  ensureFonts();
  const W = 900,
    H = 300;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  await drawBackground(ctx, W, H, "bg-profile", ["#3b1a35", "#190e20"], 0.45);
  ctx.fillStyle = d.rarityColor;
  ctx.fillRect(0, 0, W, 6);
  drawAvatar(ctx, await fetchAvatar(d.avatarUrl), 120, 150, 64, d.rarityColor);
  text(ctx, "QUÊTE TERMINÉE", 230, 78, {
    size: 20,
    bold: true,
    color: PALETTE.muted,
  });
  text(ctx, d.name, 230, 122, { size: 36, title: true, maxWidth: 475 });
  text(ctx, d.title, 230, 170, {
    size: 25,
    title: true,
    color: d.rarityColor,
    maxWidth: 475,
  });
  text(ctx, d.rarityLabel.toUpperCase(), 230, 211, {
    size: 18,
    bold: true,
    color: d.rarityColor,
  });
  const reward = [
    d.starss ? `${d.starss.toLocaleString("fr-FR")} starss` : "",
    d.xp ? `${d.xp.toLocaleString("fr-FR")} XP` : "",
  ]
    .filter(Boolean)
    .join(" - ");
  text(ctx, reward || "Récompense obtenue", 230, 252, {
    size: 20,
    bold: true,
    color: PALETTE.ink,
    maxWidth: 475,
  });
  await drawRankEmblem(ctx, 760, 130, 155, d.rank);
  text(ctx, d.rank.name, 760, 230, {
    size: 22,
    title: true,
    align: "center",
    color: d.rank.color,
  });
  return canvas.toBuffer("image/png");
}
