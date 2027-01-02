// DESTINATION: niveau/src/commands/core/role-vip.ts
/**
 * /role-vip — panneau Container pour les BOOSTERS : nom, couleur(s) / dégradé et icône de leur rôle perso.
 *  - Sections « Nom » et « Image » : menu ⋯ (Modifier / Supprimer).
 *  - Section « Couleur(s) » : menu ⋯ (Supprimer + lien vers un site de codes HEX).
 *  - Bouton bleu en bas : « Ouvrir le Color Picker » (modal : couleur primaire + secondaire, facultatives).
 * Les composants Overflow Menu / Color Picker sont en JSON brut (ui/raw.ts) car discord.js ne les gère pas encore ;
 * si Discord les refuse pour ton application, le panneau retombe automatiquement sur des boutons / des champs HEX.
 */
import {
  ChatInputCommandInteraction,
  GuildMember,
  MessageComponentInteraction,
  ModalSubmitInteraction,
  SlashCommandBuilder,
} from "discord.js";
import {
  HEX_TOOL_URL,
  ICON_LIMIT_KO,
  VipView,
  applyColors,
  applyIcon,
  applyName,
  deleteVipRole,
  fetchVipRole,
  formatColors,
  isBooster,
  parseHex,
  removeColors,
  removeIcon,
  viewOf,
  VipSaveAction,
  VipSaveLimitError,
  VipSaveRecord,
  vipSaveHistory,
  withVipSave,
} from "../../services/vip-role";
import { fail } from "../../ui/containers";
import {
  Raw,
  RawPayload,
  actionRow,
  button,
  container,
  labelColorPicker,
  labelFileUpload,
  labelTextInput,
  mediaGallery,
  modal,
  collapsible,
  overflowMenu,
  rawEdit,
  rawMessage,
  section,
  separator,
  textDisplay,
  MenuItem,
} from "../../ui/raw";
import { compressForRoleIcon } from "../../utils/image-compress";
import logger = require("../../utils/logger");

const PREFIX = "vip:";
const BLURPLE = 0x5865f2;
const ACCEPTED_ICON_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_DOWNLOAD = 8 * 1024 * 1024;

export const data = new SlashCommandBuilder()
  .setName("role-vip")
  .setDescription("Personnalise ton rôle personnalisé sur le serveur.");

/** Passe à false si Discord refuse le menu ⋯ pour cette application : le panneau utilise alors des boutons. */
let overflowSupported = true;

/** Contrôles d'une section : menu ⋯ en accessoire, ou (repli) une rangée de boutons sous le texte. */
function controls(text: string, items: MenuItem[], overflow: boolean): Raw[] {
  if (overflow) return [section([text], overflowMenu(items))];
  return [
    textDisplay(text),
    actionRow(
      ...items.map((i) =>
        button(
          i.url
            ? { label: i.label, url: i.url, emoji: i.emoji }
            : {
                customId: i.customId,
                label: i.label,
                style: i.danger ? "Danger" : "Secondary",
                disabled: i.disabled,
                emoji: i.emoji,
              },
        ),
      ),
    ),
  ];
}

export function panel(
  view: VipView,
  opts: { overflow: boolean } = { overflow: true },
): Raw {-
  const iconStatus = !view.canIcon
    ? "🔒 Les icônes de rôle se débloquent au **boost niveau 2** du serveur."
    : view.iconUrl
      ? "*Pour un meilleur aperçu et un fond transparent, il vous faut importer une image sous format **`PNG`**.*"
      : view.emoji
        ? `Emoji : ${view.emoji}`
        : "*Aucune image.*";
  const children: Raw[] = [
    ...(opts.overflow
      ? [
          section(
            [
              "## Ton rôle VIP\nPersonnalise ton rôle de booster, un grand merci à toi de soutenir le serveur ! 💜",
            ],
            overflowMenu([
              { label: "Informations de ratelimit", customId: `${PREFIX}info` },
            ]),
          ),
        ]
      : [
          textDisplay(
            "## Ton rôle VIP\nPersonnalise ton rôle de booster, un grand merci à toi de soutenir le serveur ! 💜",
          ),
          actionRow(
            button({
              customId: `${PREFIX}info`,
              label: "Informations de ratelimit",
              style: "Secondary",
            }),
          ),
        ]),
    separator(),
    ...controls(
      `### Nom du rôle\n${view.name ? `**${view.name}**` : "*Aucun rôle pour le moment — modifie le nom pour le créer.*"}`,
      [
        {
          label: "Modifier",
          customId: `${PREFIX}name_edit`,
          emoji: "<:pencil:1585131040962387968>",
        },
        {
          label: "Supprimer le rôle",
          customId: `${PREFIX}name_delete`,
          emoji: "<:colored_trashcan:1585132653118496768>",
          danger: true,
          disabled: !view.exists,
        },
      ],
      opts.overflow,
    ),
    separator(),
    ...controls(
      `### Couleur(s)\n${formatColors(view.primary, view.secondary)}`,
      [
        {
          label: "Supprimer",
          customId: `${PREFIX}color_delete`,
          emoji: "<:colored_trashcan:1585132653118496768>",
          danger: true,
          disabled: view.primary === null,
        },
        {
          label: "Trouver un code HEX",
          url: HEX_TOOL_URL,
          emoji: "🔗",
          description: "htmlcolorcodes.com",
        },
      ],
      opts.overflow,
    ),
    separator(),
    ...controls(
      `### Image du rôle\n${iconStatus}`,
      [
        {
          label: view.iconUrl ? "Modifier" : "Créer",
          customId: `${PREFIX}icon_edit`,
          emoji: "<:pencil:1585131040962387968>",
          disabled: !view.canIcon,
        },
        {
          label: "Supprimer",
          customId: `${PREFIX}icon_delete`,
          emoji: "<:colored_trashcan:1585132653118496768>",
          danger: true,
          disabled: !view.iconUrl && !view.emoji,
        },
      ],
      opts.overflow,
    ),
    ...(view.iconUrl
      ? [mediaGallery(view.iconUrl, `Image du rôle ${view.name ?? ""}`.trim())]
      : []),
    separator(),
    actionRow(
      button({
        customId: `${PREFIX}picker`,
        label: "Ouvrir le Color Picker",
        style: "Primary",
        emoji: "<:palette:1585131047102713929>",
      }),
    ),
    ...(!view.canGradient
      ? [textDisplay("-# Les dégradés ne sont pas débloqués sur ce serveur")]
      : []),
  ];
  return container(children, view.primary ?? BLURPLE);
}

const HISTORY_RULES: Array<{
  action: VipSaveAction;
  label: string;
  explanation: string;
}> = [
  {
    action: "create",
    label: "Création du rôle - 1 / 5 min",
    explanation: "Limite : 1 création toutes les 5 minutes.",
  },
  {
    action: "delete",
    label: "Suppression du rôle - 1 / 5 min",
    explanation: "Limite : 1 suppression toutes les 5 minutes.",
  },
  {
    action: "color",
    label: "Couleurs - 5 / min",
    explanation:
      "Limite : 5 modifications ou suppressions de couleur par minute.",
  },
  {
    action: "image",
    label: "Image - 3 / min",
    explanation: "Limite : 3 modifications ou suppressions d’image par minute.",
  },
];

export function informationPanel(
  history: VipSaveRecord[],
  overflow: boolean,
): Raw {
  const header = "## <:database:1585136916364402809> Historique et limites";
  const back = button({
    label: "Retour",
    customId: `${PREFIX}back`,
    style: "Secondary",
    emoji: "<:back:1585136904767016990>",
  });
  const collapsibles = HISTORY_RULES.map(({ action, label, explanation }) => {
    const saves = history.filter((save) => save.action === action).slice(0, 4);
    const lines = saves.length
      ? saves
          .map((save) => {
            const detail =
              save.detail === "created"
                ? "Rôle créé"
                : save.detail === "deleted"
                  ? "Rôle supprimé"
                  : save.detail === "removed"
                    ? "Supprimé"
                    : "Modifié";
            return `• <t:${Math.floor(save.savedAt / 1000)}:R> — ${detail}`;
          })
          .join("\n")
      : "*Aucune sauvegarde enregistrée.*";
    return {
      label,
      expanded: false,
      components: [textDisplay(`${explanation}\n\n${lines}`)],
    };
  });
  const children = [
    ...(overflow
      ? [section([header], back)]
      : [textDisplay(header), actionRow(back)]),
    separator(),
    collapsible(collapsibles),
  ];
  return container(children, BLURPLE);
}

const confirmDelete = (): Raw =>
  container(
    [
      textDisplay(
        "## <:hazardsign:1585131059295682590> Supprimer ton rôle ?\nLe rôle (nom, couleurs, image) sera **définitivement** supprimé. Tu pourras en recréer un ensuite.",
      ),
      actionRow(
        button({
          customId: `${PREFIX}del_yes`,
          label: "Oui, supprimer",
          style: "Danger",
        }),
        button({
          customId: `${PREFIX}del_no`,
          label: "Annuler",
          style: "Secondary",
        }),
      ),
    ],
    0xed4245,
  );

const noticeCard = (text: string): Raw =>
  container([textDisplay(text)], 0xed4245);
const statusCard = (text: string): Raw =>
  container(
    [textDisplay(text)],
    text.startsWith("<:interdiction:1585133385834303619>")
      ? 0xed4245
      : text.includes("<:hazardsign:1585131059295682590>")
        ? 0xfaa61a
        : text.includes("<:colored_trashcan:1585132653118496768>")
          ? 0xed4245
          : 0x57f287,
  );

export const nameModal = (current: string | null): Raw =>
  modal(`${PREFIX}m_name`, "Nom du rôle", [
    labelTextInput({
      customId: "name",
      label: "Nom du rôle",
      value: current ?? undefined,
      min: 1,
      max: 100,
      required: true,
    }),
  ]);

export const iconModal = (): Raw =>
  modal(`${PREFIX}m_icon`, "Image du rôle", [
    labelFileUpload({
      customId: "icon",
      label: "Image",
      description: `PNG, JPG ou WebP — réduite automatiquement au-delà de ${ICON_LIMIT_KO} Ko.`,
    }),
  ]);

export const colorModal = (view: VipView): Raw =>
  modal(`${PREFIX}m_color`, "Color Picker", [
    labelColorPicker({
      customId: "primary",
      label: "Couleur primaire",
      description: "Facultatif",
      defaultColor: view.primary,
    }),
    labelColorPicker({
      customId: "secondary",
      label: "Couleur secondaire (dégradé)",
      description: "Facultatif",
      defaultColor: view.secondary,
    }),
  ]);

/** Repli si le Color Picker est refusé par Discord : deux champs texte HEX. */
export const hexModal = (view: VipView): Raw =>
  modal(`${PREFIX}m_hex`, "Couleurs du rôle", [
    labelTextInput({
      customId: "primary",
      label: "Couleur primaire (HEX)",
      placeholder: "#FF0000",
      min: 3,
      max: 7,
      required: false,
      value:
        view.primary !== null
          ? `#${view.primary.toString(16).padStart(6, "0").toUpperCase()}`
          : undefined,
    }),
    labelTextInput({
      customId: "secondary",
      label: "Couleur secondaire (HEX)",
      placeholder: "#0000FF",
      min: 3,
      max: 7,
      required: false,
      value:
        view.secondary !== null
          ? `#${view.secondary.toString(16).padStart(6, "0").toUpperCase()}`
          : undefined,
    }),
  ]);

type Mode = "reply" | "update" | "edit";
type Responder =
  | ChatInputCommandInteraction
  | MessageComponentInteraction
  | ModalSubmitInteraction;

const isInvalidBody = (e: unknown): boolean =>
  (e as { code?: number })?.code === 50035;

async function send(i: Responder, mode: Mode, root: Raw): Promise<void> {
  const payload: RawPayload =
    mode === "reply" ? rawMessage(root) : rawEdit(root);
  if (mode === "reply")
    await (i as ChatInputCommandInteraction).reply(payload as never);
  else if (mode === "update")
    await (i as MessageComponentInteraction).update(payload as never);
  else await (i as MessageComponentInteraction).editReply(payload as never);
}

async function render(
  i: Responder,
  mode: Mode,
  member: GuildMember,
): Promise<void> {
  const role = await fetchVipRole(member.guild, member.id);
  const view = viewOf(member.guild, role);
  try {
    await send(i, mode, panel(view, { overflow: overflowSupported }));
  } catch (e) {
    if (!overflowSupported || !isInvalidBody(e)) throw e;
    overflowSupported = false;
    logger.warn(
      "[role-vip] Discord refuse le menu ⋯ (Overflow Menu) pour cette application : repli sur des boutons.",
    );
    await send(i, mode, panel(view, { overflow: false }));
  }
}

async function renderWithStatus(
  i: Responder,
  mode: Mode,
  member: GuildMember,
  status: string,
): Promise<void> {
  await render(i, mode, member);
  await i.followUp(rawMessage(statusCard(status)) as never);
}

const NOT_BOOSTER = "Cette commande est réservée aux **boosters** du serveur";

async function memberOf(i: Responder): Promise<GuildMember | null> {
  if (!i.guild) return null;
  return i.member instanceof GuildMember
    ? i.member
    : i.guild.members.fetch(i.user.id).catch(() => null);
}

function explain(e: unknown): string {
  if (e instanceof VipSaveLimitError) {
    const retryAt = `<t:${Math.ceil(e.retryAt / 1000)}:R>`;
    if (e.action === "create")
      return `Limite d’une création de rôle toutes les 5 minutes atteinte. Réessaie ${retryAt}.`;
    if (e.action === "delete")
      return `Limite d’une suppression de rôle toutes les 5 minutes atteinte. Réessaie ${retryAt}.`;
    if (e.action === "color")
      return `Limite de 5 modifications/suppressions de couleur par minute atteinte. Réessaie ${retryAt}.`;
    return `Limite de 3 modifications/suppressions d’image par minute atteinte. Réessaie ${retryAt}.`;
  }
  const code = (e as { code?: number })?.code;
  const msg = (e as Error)?.message ?? "erreur inconnue";
  if (code === 50013)
    return "Le bot n’a pas la permission de modifier ce rôle (« Gérer les rôles » requis, et son rôle doit être au-dessus).";
  if (code === 50035) return `Discord a refusé cette valeur : ${msg}`;
  return msg;
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const member = await memberOf(interaction);
  if (!member) {
    await interaction.reply(
      fail("Cette commande ne fonctionne que sur le serveur.") as never,
    );
    return;
  }
  if (!isBooster(member)) {
    await interaction.reply(fail(NOT_BOOSTER) as never);
    return;
  }
  await render(interaction, "reply", member);
}

export const componentPrefixes = [PREFIX];

async function downloadIcon(
  url: string,
  contentType: string | null | undefined,
): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok)
    throw new Error(
      `Téléchargement de l’image impossible (HTTP ${res.status}).`,
    );
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD)
    throw new Error("Image trop lourde (8 Mo maximum).");
  return contentType && ACCEPTED_ICON_TYPES.has(contentType)
    ? buf
    : compressForRoleIcon(buf, ICON_LIMIT_KO);
}

const fieldValue = (i: ModalSubmitInteraction, id: string): unknown => {
  try {
    return (i.fields.getField(id) as { value?: unknown }).value ?? null;
  } catch {
    return null;
  }
};
const asColor = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffff
    ? v
    : null;

export async function handleComponent(
  interaction: MessageComponentInteraction | ModalSubmitInteraction,
): Promise<void> {
  const member = await memberOf(interaction);
  if (!member) {
    await interaction.reply(
      fail("Cette action ne fonctionne que sur le serveur.") as never,
    );
    return;
  }
  if (!isBooster(member)) {
    if (interaction.isModalSubmit() && !interaction.isFromMessage())
      await interaction.reply(fail(NOT_BOOSTER) as never);
    else
      await (interaction as unknown as MessageComponentInteraction).update(
        rawEdit(
          noticeCard(`<:interdiction:1585133385834303619> ${NOT_BOOSTER}`),
        ) as never,
      );
    return;
  }

  const action = interaction.customId.slice(PREFIX.length);
  const guild = member.guild;
  let responding = false;

  try {
    if (interaction.isModalSubmit()) {
      await interaction.deferUpdate();
      let status: string;
      if (action === "m_name") {
        const role = await applyName(
          member,
          String(interaction.fields.getTextInputValue("name")),
        );
        status = `<:checkmark:1585133792631332867> Nom mis à jour : **${role.name}**`;
      } else if (action === "m_color" || action === "m_hex") {
        let primary: number | null;
        let secondary: number | null;
        if (action === "m_color") {
          primary = asColor(fieldValue(interaction, "primary"));
          secondary = asColor(fieldValue(interaction, "secondary"));
        } else {
          const p = String(fieldValue(interaction, "primary") ?? "").trim();
          const s = String(fieldValue(interaction, "secondary") ?? "").trim();
          primary = p ? parseHex(p) : null;
          secondary = s ? parseHex(s) : null;
          if ((p && primary === null) || (s && secondary === null))
            throw new Error("Code HEX invalide (exemples : #FF0000 ou F00).");
        }
        const res =
          primary === null && secondary === null
            ? null
            : await withVipSave(guild.id, member.id, "color", "modified", () =>
                applyColors(member, primary, secondary),
              );
        status = !res
          ? "<:hazardsign:1585131059295682590> Aucune couleur choisie : rien n’a changé."
          : res.note?.startsWith("Les dégradés")
            ? `<:checkmark:1585133792631332867> Couleur primaire mise à jour.\n<:hazardsign:1585131059295682590> La seconde couleur n’a pas pu être appliquée : ${res.note}`
            : `<:checkmark:1585133792631332867> Couleur(s) mises à jour.${res.note ? `\n<:hazardsign:1585131059295682590> ${res.note}` : ""}`;
      } else if (action === "m_icon") {
        const file = interaction.fields.getUploadedFiles("icon", true).first();
        if (!file) throw new Error("Aucune image reçue.");
        await withVipSave(
          guild.id,
          member.id,
          "image",
          "modified",
          async () => {
            await applyIcon(
              member,
              await downloadIcon(file.url, file.contentType),
            );
          },
        );
        responding = true;
        await render(interaction, "edit", member);
        return;
      } else {
        return;
      }
      responding = true;
      await render(interaction, "edit", member);
      if (status.includes("<:hazardsign:1585131059295682590>"))
        await interaction.followUp(rawMessage(statusCard(status)) as never);
      return;
    }

    switch (action) {
      case "info": {
        const history = HISTORY_RULES.flatMap(({ action: saveAction }) =>
          vipSaveHistory(guild.id, member.id, saveAction),
        );
        await interaction.update(
          rawEdit(informationPanel(history, overflowSupported)) as never,
        );
        return;
      }
      case "back":
        await render(interaction, "update", member);
        return;
      case "name_edit": {
        const role = await fetchVipRole(guild, member.id);
        await interaction.showModal(nameModal(role?.name ?? null) as never);
        return;
      }
      case "icon_edit": {
        if (!viewOf(guild, null).canIcon) {
          responding = true;
          await renderWithStatus(
            interaction,
            "update",
            member,
            "🔒 Les icônes de rôle se débloquent au boost niveau 2 du serveur.",
          );
          return;
        }
        await interaction.showModal(iconModal() as never);
        return;
      }
      case "picker": {
        const view = viewOf(guild, await fetchVipRole(guild, member.id));
        try {
          await interaction.showModal(colorModal(view) as never);
        } catch (e) {
          if (!isInvalidBody(e)) throw e;
          logger.warn(
            "[role-vip] Discord refuse le Color Picker pour cette application : repli sur des champs HEX.",
          );
          await interaction.showModal(hexModal(view) as never);
        }
        return;
      }
      case "name_delete":
        await interaction.update(rawEdit(confirmDelete()) as never);
        return;
      case "del_no":
        await render(interaction, "update", member);
        return;
      case "del_yes":
        await interaction.deferUpdate();
        await withVipSave(guild.id, member.id, "delete", "deleted", () =>
          deleteVipRole(guild, member.id, `Supprimé par ${member.user.tag}`),
        );
        responding = true;
        await render(interaction, "edit", member);
        return;
      case "color_delete":
        await interaction.deferUpdate();
        await withVipSave(guild.id, member.id, "color", "removed", () =>
          removeColors(member),
        );
        responding = true;
        await render(interaction, "edit", member);
        return;
      case "icon_delete":
        await interaction.deferUpdate();
        await withVipSave(guild.id, member.id, "image", "removed", () =>
          removeIcon(member),
        );
        responding = true;
        await render(interaction, "edit", member);
        return;
      default:
        return;
    }
  } catch (e) {
    logger.warn(`[role-vip] ${action} : ${(e as Error).message}`);
    const text = `<:interdiction:1585133385834303619> ${explain(e)}`;
    if (responding) {
      logger.error(
        `[role-vip] réponse d'état impossible : ${(e as Error).message}`,
      );
      return;
    }
    responding = true;
    try {
      if (interaction.deferred || interaction.replied)
        await renderWithStatus(interaction, "edit", member, text);
      else if (interaction.isModalSubmit())
        await interaction.reply(fail(explain(e)) as never);
      else await renderWithStatus(interaction, "update", member, text);
    } catch (e2) {
      logger.error(
        `[role-vip] réponse d'erreur impossible : ${(e2 as Error).message}`,
      );
    }
  }
}
