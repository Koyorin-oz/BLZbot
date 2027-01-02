import {
  ChatInputCommandInteraction,
  MessageComponentInteraction,
  PermissionFlagsBits,
  Role,
  SlashCommandBuilder,
} from "discord.js";
import { addBonusYellowStars, currentDay } from "../../services/noel/service";
import {
  assignVipRole,
  deleteVipRoleById,
  fetchVipRole,
  isBooster,
  VipSaveAction,
  vipRoleOwner,
  vipSaveHistory,
  vipSaveUsage,
} from "../../services/vip-role";
import { meta } from "../../services/users";
import { fail, ok } from "../../ui/containers";
import {
  Raw,
  actionRow,
  button,
  container,
  rawEdit,
  rawMessage,
  separator,
  textDisplay,
} from "../../ui/raw";

const PREFIX = "adminvip:";
const HISTORY_LIMITS: Array<{
  action: VipSaveAction;
  label: string;
  limit: string;
}> = [
  { action: "create", label: "Création", limit: "1 / 5 min" },
  { action: "delete", label: "Suppression", limit: "1 / 5 min" },
  { action: "color", label: "Couleurs", limit: "5 / min" },
  { action: "image", label: "Images", limit: "3 / min" },
];

export const data = new SlashCommandBuilder()
  .setName("admin")
  .setDescription("Commandes réservées aux administrateurs.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((s) =>
    s
      .setName("role-vip")
      .setDescription("Gérer et attribuer un rôle VIP.")
      .addRoleOption((o) =>
        o
          .setName("role")
          .setDescription("Rôle à gérer ou à attribuer")
          .setRequired(true),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName("etoiles-communes")
      .setDescription("Ajouter des étoiles communes à l’événement de Noël.")
      .addIntegerOption((o) =>
        o
          .setName("nombre")
          .setDescription("Nombre d’étoiles à ajouter")
          .setMinValue(1)
          .setMaxValue(24)
          .setRequired(true),
      ),
  );

const roleSelect = (roleId: string, actorId: string): Raw =>
  actionRow({
    type: 5,
    custom_id: `${PREFIX}member:${roleId}:${actorId}`,
    placeholder: "Choisis le membre concerné",
    min_values: 1,
    max_values: 1,
  });

function rolePanel(role: Role, actorId: string): Raw {
  const owner = vipRoleOwner(role.guild.id, role.id);
  const colorOf = (value: number): string =>
    `#${value.toString(16).padStart(6, "0").toUpperCase()}`;
  const colors = role.colors.primaryColor
    ? `${colorOf(role.colors.primaryColor)}${role.colors.secondaryColor ? ` → ${colorOf(role.colors.secondaryColor)}` : ""}`
    : "Aucune";
  const ownerLine = owner
    ? `Membre associé : <@${owner.userId}>`
    : "Ce rôle n’est pas encore associé à un VIP.";
  const icon = role.iconURL({ extension: "png", size: 256 });
  const emoji = role.unicodeEmoji;
  return container(
    [
      textDisplay(
        `## Rôle VIP — ${role.name}\n${ownerLine}\nCouleur(s) : **${colors}**${icon ? `\nIcône : [voir l’image](${icon})` : emoji ? `\nEmoji : ${emoji}` : "\nIcône : aucune"}`,
      ),
      separator(),
      roleSelect(role.id, actorId),
      actionRow(
        ...(owner
          ? [
              button({
                customId: `${PREFIX}info:${role.id}:${actorId}`,
                label: "Plus d’infos",
                emoji: "ℹ️",
              }),
            ]
          : []),
        button({
          customId: `${PREFIX}delete:${role.id}:${actorId}`,
          label: "Supprimer",
          style: "Danger",
          emoji: "🗑️",
        }),
      ),
    ],
    0x5865f2,
  );
}

function historyPanel(
  guildId: string,
  userId: string,
  roleId: string,
  actorId: string,
): Raw {
  const history = HISTORY_LIMITS.flatMap(({ action }) =>
    vipSaveHistory(guildId, userId, action),
  );
  const usage = vipSaveUsage(guildId, userId);
  const lines = HISTORY_LIMITS.map(({ action, label, limit }) => {
    const records = history
      .filter((record) => record.action === action)
      .slice(0, 4);
    const current = usage.find((item) => item.action === action)!;
    const recent = records.length
      ? records
          .map(
            (record) =>
              `• <t:${Math.floor(record.savedAt / 1000)}:R> — ${record.detail}`,
          )
          .join("\n")
      : "• Aucune sauvegarde enregistrée.";
    return `**${label} — ${limit}** - Utilisation actuelle : **${current.used}/${current.limit}**${current.retryAt ? ` (réessaie <t:${Math.ceil(current.retryAt / 1000)}:R>)` : ""}\n${recent}`;
  }).join("\n\n");
  return container(
    [
      textDisplay(
        `## Historique et limites de <@${userId}>\n${lines}\n\n-# Les actions administratives ne consomment pas ces quotas.`,
      ),
      actionRow(
        button({
          customId: `${PREFIX}back:${roleId}:${actorId}`,
          label: "Retour",
          emoji: "↩️",
        }),
      ),
    ],
    0x5865f2,
  );
}

function confirmation(
  role: Role,
  actorId: string,
  targetId: string,
  text: string,
  action: "delete" | "replace",
): Raw {
  const actions =
    action === "replace"
      ? [
          button({
            customId: `${PREFIX}noop:${role.id}:${actorId}:back`,
            label: "Revenir en arrière",
          }),
          button({
            customId: `${PREFIX}noop:${role.id}:${actorId}:keep`,
            label: "Garder l’ancien",
          }),
          button({
            customId: `${PREFIX}apply:${role.id}:${actorId}:${targetId}`,
            label: "Passer au nouveau",
            style: "Success",
          }),
        ]
      : [
          button({
            customId: `${PREFIX}delete-confirm:${role.id}:${actorId}`,
            label: "Oui, supprimer",
            style: "Danger",
          }),
          button({
            customId: `${PREFIX}back:${role.id}:${actorId}`,
            label: "Annuler",
          }),
        ];
  return container(
    [textDisplay(text), actionRow(...actions)],
    action === "replace" ? 0xfaa61a : 0xed4245,
  );
}

function canManage(role: Role): string | null {
  if (role.managed) return "Rôle géré par discord";
  if (role.id === role.guild.id || !role.editable) return "Rôle trop haut";
  return null;
}

async function fetchRole(
  guild: NonNullable<MessageComponentInteraction["guild"]>,
  roleId: string,
): Promise<Role | null> {
  try {
    return await guild.roles.fetch(roleId);
  } catch (error) {
    if ((error as { code?: number }).code === 10011) return null;
    throw error;
  }
}

async function fetchMember(
  guild: NonNullable<MessageComponentInteraction["guild"]>,
  userId: string,
) {
  try {
    return await guild.members.fetch(userId);
  } catch (error) {
    if ((error as { code?: number }).code === 10007) return null;
    throw error;
  }
}

function adminAllowed(interaction: MessageComponentInteraction): boolean {
  return !!interaction.memberPermissions?.has(
    PermissionFlagsBits.Administrator,
  );
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply(fail("Réservé aux administrateurs.") as never);
    return;
  }

  if (interaction.options.getSubcommand() === "etoiles-communes") {
    if (meta("noel_distributed")) {
      await interaction.reply(
        fail(
          "La distribution des récompenses de Noël a déjà eu lieu.",
        ) as never,
      );
      return;
    }
    const amount = interaction.options.getInteger("nombre", true);
    const total = addBonusYellowStars(amount);
    await interaction.reply(
      ok(
        `⭐ ${amount} étoile(s) commune(s) ajoutée(s). Total : **${total}** (jour ${currentDay()}).`,
      ),
    );
    return;
  }

  if (!interaction.guild) {
    await interaction.reply(
      fail("Cette commande fonctionne uniquement sur un serveur.") as never,
    );
    return;
  }
  const selectedRole = interaction.options.getRole("role", true);
  const role =
    interaction.guild.roles.cache.get(selectedRole.id) ??
    (await fetchRole(interaction.guild, selectedRole.id));
  if (!role) {
    await interaction.reply(
      fail("Ce rôle est introuvable sur le serveur.") as never,
    );
    return;
  }
  const error = canManage(role);
  if (error && !vipRoleOwner(interaction.guild.id, role.id)) {
    await interaction.reply(fail(error) as never);
    return;
  }
  await interaction.reply(
    rawMessage(rolePanel(role, interaction.user.id)) as never,
  );
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(
  interaction: MessageComponentInteraction,
): Promise<void> {
  if (!adminAllowed(interaction)) {
    await interaction.reply(fail("Réservé aux administrateurs.") as never);
    return;
  }

  const [, action, roleId, actorId, targetId] = interaction.customId.split(":");
  if (actorId !== interaction.user.id) {
    await interaction.reply(
      fail(
        "Seul l’administrateur ayant lancé la commande peut utiliser ces contrôles.",
      ) as never,
    );
    return;
  }
  const guild = interaction.guild;
  const role =
    guild?.roles.cache.get(roleId) ??
    (guild ? await fetchRole(guild, roleId) : null);
  if (!guild || !role) {
    await interaction.reply(
      fail("Ce rôle est introuvable sur le serveur.") as never,
    );
    return;
  }

  if (interaction.isUserSelectMenu() && action === "member") {
    const target = await fetchMember(guild, interaction.values[0]);
    if (!target) {
      await interaction.update(
        rawEdit(
          container([textDisplay("❌ Membre introuvable.")], 0xed4245),
        ) as never,
      );
      return;
    }
    const error = canManage(role);
    if (error) {
      await interaction.update(
        rawEdit(container([textDisplay(`❌ ${error}`)], 0xed4245)) as never,
      );
      return;
    }
    const existingOwner = vipRoleOwner(guild.id, role.id);
    if (existingOwner?.userId === target.id) {
      await interaction.update(
        rawEdit(rolePanel(role, interaction.user.id)) as never,
      );
      return;
    }
    const currentRole = await fetchVipRole(guild, target.id);
    if (!isBooster(target)) {
      await interaction.update(
        rawEdit(
          confirmation(
            role,
            interaction.user.id,
            target.id,
            "L'utilisateur n'est pas premium. Faut-il supprimer ce rôle ?",
            "delete",
          ),
        ) as never,
      );
      return;
    }
    if (currentRole) {
      await interaction.update(
        rawEdit(
          confirmation(
            role,
            interaction.user.id,
            target.id,
            `## Confirmer le changement de rôle VIP\n**${currentRole.name} → ${role.name}**`,
            "replace",
          ),
        ) as never,
      );
      return;
    }
    await interaction.deferUpdate();
    await assignVipRole(
      target,
      role,
      `Rôle VIP attribué par ${interaction.user.tag}`,
    );
    await interaction.editReply(
      rawEdit(rolePanel(role, interaction.user.id)) as never,
    );
    return;
  }

  if (action === "info") {
    const owner = vipRoleOwner(guild.id, role.id);
    await interaction.update(
      rawEdit(
        owner
          ? historyPanel(guild.id, owner.userId, role.id, interaction.user.id)
          : container(
              [
                textDisplay(
                  "Aucun historique de limites : ce rôle n’est associé à aucun VIP.",
                ),
                actionRow(
                  button({
                    customId: `${PREFIX}back:${role.id}:${interaction.user.id}`,
                    label: "Retour",
                    emoji: "↩️",
                  }),
                ),
              ],
              0x5865f2,
            ),
      ) as never,
    );
    return;
  }
  if (action === "back") {
    await interaction.update(
      rawEdit(rolePanel(role, interaction.user.id)) as never,
    );
    return;
  }
  if (action === "delete") {
    const error = canManage(role);
    if (error) {
      await interaction.update(
        rawEdit(container([textDisplay(`❌ ${error}`)], 0xed4245)) as never,
      );
      return;
    }
    await interaction.update(
      rawEdit(
        confirmation(
          role,
          interaction.user.id,
          "",
          `Supprimer définitivement le rôle **${role.name}** ?`,
          "delete",
        ),
      ) as never,
    );
    return;
  }
  if (action === "delete-confirm") {
    const error = canManage(role);
    if (error) {
      await interaction.update(
        rawEdit(container([textDisplay(`❌ ${error}`)], 0xed4245)) as never,
      );
      return;
    }
    await interaction.deferUpdate();
    await deleteVipRoleById(
      guild,
      role,
      `Rôle VIP supprimé par ${interaction.user.tag}`,
    );
    await interaction.editReply(
      rawEdit(
        container(
          [textDisplay(`🗑️ Le rôle **${role.name}** a été supprimé.`)],
          0x57f287,
        ),
      ) as never,
    );
    return;
  }
  if (action === "noop") {
    await interaction.update(
      rawEdit(rolePanel(role, interaction.user.id)) as never,
    );
    return;
  }
  if (action === "apply" && targetId) {
    const target = await guild.members.fetch(targetId);
    const error = canManage(role);
    if (error) {
      await interaction.update(
        rawEdit(container([textDisplay(`❌ ${error}`)], 0xed4245)) as never,
      );
      return;
    }
    await interaction.deferUpdate();
    await assignVipRole(
      target,
      role,
      `Rôle VIP attribué par ${interaction.user.tag}`,
    );
    await interaction.editReply(
      rawEdit(rolePanel(role, interaction.user.id)) as never,
    );
  }
}
