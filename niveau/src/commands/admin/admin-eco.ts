// DESTINATION: niveau/src/commands/admin/admin-eco.ts
import { ChatInputCommandInteraction, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import db from '../../database/database';
import { grantStarss, spendStarss } from '../../services/economy';
import { addTp } from '../../services/groups';
import { grantXp } from '../../services/progression';
import { getUser } from '../../services/users';
import { fail, ok } from '../../ui/containers';
import { money } from '../_shared';

export const data = new SlashCommandBuilder()
    .setName('admin-eco')
    .setDescription('Administration de l’économie et de la progression.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) => s.setName('donner').setDescription('Donner starss / XP / TP')
        .addUserOption((o) => o.setName('membre').setDescription('Joueur').setRequired(true))
        .addStringOption((o) => o.setName('type').setDescription('Quoi ?').setRequired(true).addChoices({ name: 'Starss', value: 'starss' }, { name: 'XP (récompense)', value: 'xp' }, { name: 'TP', value: 'tp' }))
        .addIntegerOption((o) => o.setName('montant').setDescription('Quantité').setMinValue(1).setRequired(true)))
    .addSubcommand((s) => s.setName('retirer').setDescription('Retirer des starss')
        .addUserOption((o) => o.setName('membre').setDescription('Joueur').setRequired(true))
        .addIntegerOption((o) => o.setName('montant').setDescription('Quantité').setMinValue(1).setRequired(true)))
    .addSubcommand((s) => s.setName('reset').setDescription('⚠️ Remettre un joueur à zéro')
        .addUserOption((o) => o.setName('membre').setDescription('Joueur').setRequired(true))
        .addBooleanOption((o) => o.setName('confirmer').setDescription('Mettre true pour confirmer').setRequired(true)));

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const reply = (p: unknown) => interaction.reply(p as never);
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) { await reply(fail('Réservé aux administrateurs.')); return; }
    const target = interaction.options.getUser('membre', true);
    getUser(target.id, target.username);
    const sub = interaction.options.getSubcommand();

    if (sub === 'donner') {
        const type = interaction.options.getString('type', true);
        const n = interaction.options.getInteger('montant', true);
        if (type === 'starss') grantStarss(target.id, n);
        else if (type === 'xp') grantXp(target.id, n, 'reward');
        else addTp(target.id, n);
        await reply(ok(`${n.toLocaleString('fr-FR')} ${type} donnés à <@${target.id}>.`));
    } else if (sub === 'retirer') {
        const n = interaction.options.getInteger('montant', true);
        await reply(spendStarss(target.id, n) ? ok(`${money(n)} retirés à <@${target.id}>.`) : fail('Solde insuffisant.'));
    } else {
        if (!interaction.options.getBoolean('confirmer', true)) { await reply(fail('Annulé.')); return; }
        db.transaction(() => {
            for (const t of ['quest_state', 'quest_done', 'noel_slots', 'noel_achievements']) db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(target.id);
            db.prepare('DELETE FROM group_members WHERE user_id = ?').run(target.id);
            db.prepare('DELETE FROM noel_user WHERE user_id = ?').run(target.id);
            db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
        })();
        await reply(ok(`🧹 <@${target.id}> remis à zéro.`));
    }
}
