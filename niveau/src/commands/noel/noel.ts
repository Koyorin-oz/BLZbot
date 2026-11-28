// DESTINATION: niveau/src/commands/noel/noel.ts
import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { COMMON_QUESTS, INDIVIDUAL_BY_KEY, NOEL_DAYS, finalRedStars } from '../../services/noel/config';
import {
    currentDay, dayStatuses, getAchievements, getRedStars, getSlots, isEventActive, metricValue, totalRedStars, yellowStars,
} from '../../services/noel/service';
import { getUser } from '../../services/users';
import { COLORS, card, fail, v2 } from '../../ui/containers';
import { progressBar } from '../../utils/discord';
import { fmt } from '../../utils/time';

export const data = new SlashCommandBuilder()
    .setName('noel')
    .setDescription('Event de Noël : le traîneau, tes quêtes et tes étoiles.')
    .addSubcommand((s) => s.setName('traineau').setDescription('État du traîneau : étoiles communes et rouges'))
    .addSubcommand((s) => s.setName('quetes').setDescription('Tes 3 quêtes individuelles et tes succès de Noël'));

const STATUS_ICON = { success: '⭐', failed: '❌', open: '🟡', future: '▫️' } as const;

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const uid = interaction.user.id;
    getUser(uid, interaction.user.username);

    if (interaction.options.getSubcommand() === 'traineau') {
        const yellow = yellowStars();
        const statuses = dayStatuses();
        const grid = [0, 6, 12, 18].map((s) => statuses.slice(s, s + 6).map((x) => STATUS_ICON[x]).join(' ')).join('\n');
        const mine = getRedStars(uid);
        const day = currentDay();
        const fields = [
            { name: 'Étoiles communes', value: `⭐ **${yellow}/${NOEL_DAYS}** ${progressBar(yellow / NOEL_DAYS, 12)}\n${grid}` },
            { name: 'Tes étoiles rouges', value: `🔴 **${mine}** — projection au 25 décembre : **${finalRedStars(mine, yellow)}** (${yellow}/${NOEL_DAYS} × ${mine})\n🎁 Étoiles rouges dans le traîneau : **${fmt(totalRedStars())}**` },
        ];
        if (isEventActive()) {
            const def = COMMON_QUESTS[day - 1];
            fields.push({ name: `Quête commune du jour (${day}/${NOEL_DAYS})`, value: `${def.title}\n**${fmt(metricValue(def, day))}** / ${def.mode === 'limit' ? `moins de ${fmt(def.goal)}` : fmt(def.goal)} ${def.unit}` });
        }
        await interaction.reply(v2(card({
            title: '🛷 Le traîneau du Père Noël',
            description: `Réparer le traîneau demande **${NOEL_DAYS} étoiles communes** : une par jour si le serveur réussit la quête commune avant minuit.`,
            color: COLORS.noel,
            fields,
            footer: isEventActive() ? undefined : day < 1 ? 'L’event n’a pas encore commencé.' : 'L’event est terminé.',
        })) as never);
        return;
    }

    if (!isEventActive()) { await interaction.reply(fail('L’event de Noël n’est pas en cours.') as never); return; }
    const slots = getSlots(uid);
    await interaction.reply(v2(card({
        title: '🎄 Tes quêtes de Noël',
        color: COLORS.noel,
        fields: [
            ...slots.map((s, i) => {
                const def = INDIVIDUAL_BY_KEY.get(s.key)!;
                return { name: `${i + 1}. ${def.title}`, value: `${progressBar(s.progress / def.goal, 10)} ${fmt(s.progress)}/${fmt(def.goal)} · 🎁 ${fmt(def.starss)} starss + ${def.redStars} 🔴` };
            }),
            { name: 'Récapitulatif', value: `🔴 Étoiles rouges : **${getRedStars(uid)}**\n🏅 Succès de Noël : **${getAchievements(uid).length}/6**` },
        ],
        footer: 'Une quête terminée est remplacée immédiatement par une nouvelle.',
    }), { ephemeral: true }) as never);
}
