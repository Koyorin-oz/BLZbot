// DESTINATION: niveau/src/render/shop.ts
import { createCanvas } from "canvas";
import { ensureFonts } from "./common";
import {
  PALETTE,
  chip,
  drawBackground,
  drawIcon,
  drawProgressBar,
  panel,
  text,
} from "./theme";

export type ShopState = "ready" | "active" | "cooldown" | "poor";

export interface ShopItemInput {
  slug: "icon-boost-xp" | "icon-boost-starss";
  name: string;
  price: number;
  state: ShopState;
  /** Ligne d'état : « Actif encore 42 min », « Rachat dans 2 h 10 »… */
  detail: string;
}

const fmt = (n: number): string => Math.floor(n).toLocaleString("fr-FR");
const CHIP: Record<ShopState, { label: string; color: string }> = {
  ready: { label: "DISPONIBLE", color: PALETTE.ok },
  active: { label: "ACTIF", color: PALETTE.gold },
  cooldown: { label: "RECHARGE", color: PALETTE.blurple },
  poor: { label: "FONDS INSUFFISANTS", color: PALETTE.bad },
};

/** Bannière de la boutique : solde + 2 cartes avec barre « financement » (solde / prix). */
export async function renderShop(
  balance: number,
  items: ShopItemInput[],
): Promise<Buffer> {
  ensureFonts();
  const W = 1000,
    H = 440;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  await drawBackground(ctx, W, H, "bg-profile", ["#54151a", "#260b12"], 0.45);

  text(ctx, "BOUTIQUE", 50, 62, { size: 38, title: true });
  // Solde
  panel(ctx, 600, 26, 350, 54, {
    r: 27,
    fill: "#00000066",
    stroke: "#ffffff22",
  });
  const coin = await drawIcon(ctx, "icon-starss", 634, 53, 36);
  if (!coin) {
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(634, 53, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, `${fmt(balance)} starss`, 930, 63, {
    size: 26,
    bold: true,
    align: "right",
  });

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const x = 40 + i * 470,
      y = 110,
      w = 440,
      h = 300;
    panel(ctx, x, y, w, h, {
      r: 26,
      fill: "#ffffff14",
      stroke: it.state === "poor" ? "#ed424555" : "#ffffff22",
    });
    const drawn = await drawIcon(ctx, it.slug, x + 70, y + 76, 92);
    if (!drawn) {
      ctx.fillStyle = it.slug === "icon-boost-xp" ? "#5865f2" : "#f1c40f";
      ctx.beginPath();
      ctx.arc(x + 70, y + 76, 42, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, "X2", x + 70, y + 90, {
        size: 36,
        title: true,
        color: "#10131c",
        align: "center",
      });
    }
    text(ctx, it.name, x + 134, y + 70, {
      size: 28,
      bold: true,
      maxWidth: w - 154,
    });
    text(ctx, `${fmt(it.price)} starss - 1 heure`, x + 134, y + 106, {
      size: 22,
      color: PALETTE.gold,
      bold: true,
    });
    const c = CHIP[it.state];
    chip(ctx, c.label, x + 24, y + 144, c.color);
    text(ctx, it.detail, x + 24, y + 214, {
      size: 21,
      color: PALETTE.muted,
      maxWidth: w - 48,
    });

    // Barre « financement » : où en est ton solde par rapport au prix
    const ratio = Math.min(1, balance / it.price);
    drawProgressBar(ctx, {
      x: x + 24,
      y: y + 236,
      w: w - 48,
      h: 26,
      ratio,
      from: ratio >= 1 ? "#1e8449" : "#c0392b",
      to: ratio >= 1 ? "#57f287" : "#f1c40f",
      glow: ratio >= 1,
    });
    text(
      ctx,
      ratio >= 1
        ? "Solde suffisant"
        : `${fmt(it.price - balance)} starss manquants`,
      x + w / 2,
      y + 256,
      { size: 16, bold: true, align: "center" },
    );
  }
  return canvas.toBuffer("image/png");
}
