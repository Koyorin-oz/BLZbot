// DESTINATION: niveau/src/commands/core/payer.ts
import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { payUser, PAY_COOLDOWN_MS } from '../../services/economy';
import { getUser } from '../../services/users';
import { COLORS, card, fail, v2 } from '../../ui/containers';
import { money, ts } from '../_shared';

export const data = new SlashCommandBuilder()
    .setName('payer')
    .setDescription('Envoie des starss à un membre (une fois toutes les 30 min).')
    .addUserOption((o) => o.setName('membre').setDescription('Le destinataire').setRequired(true))
    .addIntegerOption((o) => o.setName('montant').setDescription('Montant en starss').setMinValue(1).setRequired(true));

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const target = interaction.options.getUser('membre', true);
    const amount = interaction.options.getInteger('montant', true);
    if (target.bot) { await interaction.reply(fail('Tu ne peux pas payer un bot.') as never); return; }
    getUser(interaction.user.id, interaction.user.username);
    getUser(target.id, target.username);
    const res = payUser(interaction.user.id, target.id, amount);
    if (res.ok) {
        await interaction.reply(v2(card({ description: `💸 <@${interaction.user.id}> a envoyé **${money(amount)}** à <@${target.id}>.`, color: COLORS.ok }), { mentions: [target.id] }) as never);
        return;
    }
    const messages = { self: 'Tu ne peux pas te payer toi-même.', amount: 'Montant invalide.', funds: 'Tu n’as pas assez de starss.' } as const;
    const text = res.reason === 'cooldown'
        ? `⏳ /payer est limité à une fois toutes les ${PAY_COOLDOWN_MS / 60_000} min — prochain paiement ${ts(res.retryAt)}.`
        : messages[res.reason];
    await interaction.reply(fail(text) as never);
}
