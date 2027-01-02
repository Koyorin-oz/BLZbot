// DESTINATION: niveau/src/commands/noel/noel-admin.ts
import {
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { env } from "../../config/env";
import {
  addRedStars,
  currentDay,
  distributeStars,
  resetNoel,
  tick,
  yellowStars,
} from "../../services/noel/service";
import { card, fail, ok, v2 } from "../../ui/containers";

export const data = new SlashCommandBuilder()
  .setName("noel-admin")
  .setDescription("Administration de l’event de Noël.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((s) =>
    s
      .setName("etat")
      .setDescription("Jour courant, étoiles communes, configuration"),
  )
  .addSubcommand((s) =>
    s
      .setName("etoiles")
      .setDescription("Donner des étoiles rouges")
      .addUserOption((o) =>
        o.setName("membre").setDescription("Joueur").setRequired(true),
      )
      .addIntegerOption((o) =>
        o
          .setName("nombre")
          .setDescription("Nombre")
          .setMinValue(1)
          .setMaxValue(500)
          .setRequired(true),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName("tick")
      .setDescription("Forcer la mise à jour des quêtes communes"),
  )
  .addSubcommand((s) =>
    s
      .setName("distribuer")
      .setDescription("Forcer la distribution finale (une seule fois)"),
  )
  .addSubcommand((s) =>
    s
      .setName("reset")
      .setDescription("⚠️ Réinitialiser TOUT l’event")
      .addBooleanOption((o) =>
        o
          .setName("confirmer")
          .setDescription("Mettre true pour confirmer")
          .setRequired(true),
      ),
  );

const chan = (id: string | null, name: string): string =>
  id ? `<#${id}>` : `⚠️ ${name} manquant`;

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const reply = (p: unknown) => interaction.reply(p as never);
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await reply(fail("Réservé aux administrateurs."));
    return;
  }
  switch (interaction.options.getSubcommand()) {
    case "etat":
      await reply(
        v2(
          card({
            title: "🎄 Event Noël — état",
            description: `Début : \`${env.noelStart}\` - Jour courant : **${currentDay()}** · Étoiles communes : **${yellowStars()}/24**`,
            fields: [
              {
                name: "Salons",
                value: `Quête commune : ${chan(env.channels.noelCommon, "NOEL_COMMON_CHANNEL")}\nGénéral : ${chan(env.channels.general, "GENERAL_CHANNEL")}\nMédias : ${chan(env.channels.medias, "MEDIAS_CHANNEL")}`,
              },
            ],
          }),
          { ephemeral: true },
        ),
      );
      return;
    case "etoiles": {
      const user = interaction.options.getUser("membre", true);
      const n = interaction.options.getInteger("nombre", true);
      addRedStars(user.id, n);
      await reply(ok(`🔴 +${n} étoile(s) rouge(s) pour <@${user.id}>.`));
      return;
    }
    case "tick":
      await interaction.deferReply({ flags: 64 });
      await tick(interaction.client);
      await interaction.editReply(
        ok("Mise à jour effectuée.", { ephemeral: false }) as never,
      );
      return;
    case "distribuer":
      await interaction.deferReply({ flags: 64 });
      await distributeStars(interaction.client);
      await interaction.editReply(
        ok("🎅 Distribution lancée (ignorée si déjà effectuée).", {
          ephemeral: false,
        }) as never,
      );
      return;
    case "reset":
      if (!interaction.options.getBoolean("confirmer", true)) {
        await reply(fail("Annulé."));
        return;
      }
      resetNoel();
      await reply(ok("🧹 Event de Noël réinitialisé."));
  }
}
