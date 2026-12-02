// DESTINATION: niveau/src/commands/noel/noel.ts
import { AttachmentBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { renderNoelQuests, renderSleigh } from '../../render/noel';
import { COMMON_QUESTS, INDIVIDUAL_BY_KEY, INDIVIDUAL_QUESTS, NOEL_DAYS, finalRedStars } from '../../services/noel/config';
import {
    currentDay, dayStatuses, getAchievements, getRedStars, getSlots, isEventActive, metricValue, totalRedStars, yellowStars,
} from '../../services/noel/service';
import { getUser } from '../../services/users';
import { COLORS, card, fail, row, v2, v2Edit } from '../../ui/containers';
import { fmt } from '../../utils/time';

const PREFIX = 'noel:';

export const data = new SlashCommandBuilder()
    .setName('noel')
    .setDescription('Event de Noël : le traîneau, tes quêtes et tes étoiles.')
    .addSubcommand((s) => s.setName('traineau').setDescription('État du traîneau : étoiles communes et rouges'))
    .addSubcommand((s) => s.setName('quetes').setDescription('Tes 3 quêtes individuelles et tes succès de Noël'));

export async function noelQuestsView(userId: string) {
    const slots = getSlots(userId);
    const owned = new Set(getAchievements(userId));
    const png = await renderNoelQuests({
        red: getRedStars(userId),
        slots: slots.map((sl) => { const def = INDIVIDUAL_BY_KEY.get(sl.key)!; return { title: def.title, progress: sl.progress, goal: def.goal, starss: def.starss, red: def.redStars }; }),
        achievements: INDIVIDUAL_QUESTS.map((q) => ({ slug: `ach-${q.key}`, label: q.title, owned: owned.has(q.key) })),
    });
    return {
        container: card({
            image: 'quetes-noel.png',
            imageAlt: `Quêtes de Noël : ${slots.map((sl) => { const def = INDIVIDUAL_BY_KEY.get(sl.key)!; return `${def.title} (${sl.progress}/${def.goal})`; }).join(' ; ')}`,
            color: COLORS.noel,
            footer: 'Une quête terminée est remplacée immédiatement par une nouvelle.',
            rows: [row(new ButtonBuilder()
                .setCustomId(`${PREFIX}refresh:${userId}`)
                .setLabel('Rafraîchir')
                .setEmoji('🔄')
                .setStyle(ButtonStyle.Secondary))],
        }),
        files: [new AttachmentBuilder(png, { name: 'quetes-noel.png' })],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const uid = interaction.user.id;
    getUser(uid, interaction.user.username);

    if (interaction.options.getSubcommand() === 'traineau') {
        await interaction.deferReply();
        const yellow = yellowStars();
        const mine = getRedStars(uid);
        const day = currentDay();
        const png = await renderSleigh({ yellow, days: NOEL_DAYS, statuses: dayStatuses(), mine, projected: finalRedStars(mine, yellow), totalRed: totalRedStars() });
        let today = '';
        if (isEventActive()) {
            const def = COMMON_QUESTS[day - 1];
            today = `**Quête commune du jour (${day}/${NOEL_DAYS})** — ${def.title}\n**${fmt(metricValue(def, day))}** / ${def.mode === 'limit' ? `moins de ${fmt(def.goal)}` : fmt(def.goal)} ${def.unit}`;
        }
        await interaction.editReply(v2(card({
            image: 'traineau.png',
            imageAlt: `Traîneau : ${yellow}/${NOEL_DAYS} étoiles communes. Tes étoiles rouges : ${mine}, ${finalRedStars(mine, yellow)} ouvertes le 25 décembre.`,
            description: today || undefined,
            color: COLORS.noel,
            footer: isEventActive() ? undefined : day < 1 ? 'L’event n’a pas encore commencé.' : 'L’event est terminé.',
        }), { files: [new AttachmentBuilder(png, { name: 'traineau.png' })] }) as never);
        return;
    }

    if (!isEventActive()) { await interaction.reply(fail('L’event de Noël n’est pas en cours.') as never); return; }
    await interaction.deferReply({ flags: 64 });
    const { container, files } = await noelQuestsView(uid);
    await interaction.editReply(v2(container, { files }) as never);
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    const [, action, ownerId] = interaction.customId.split(':');
    if (action !== 'refresh') return;
    if (interaction.user.id !== ownerId) {
        await interaction.reply(fail('Ces quêtes ne sont pas les vôtres.') as never);
        return;
    }
    await interaction.deferUpdate();
    if (!isEventActive()) {
        await interaction.editReply(fail('L’event de Noël n’est plus en cours.') as never);
        return;
    }
    const { container, files } = await noelQuestsView(ownerId);
    await interaction.editReply(v2Edit(container, { files }) as never);
}