// DESTINATION: niveau/src/commands/noel/calendrier.ts
import { AttachmentBuilder, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { renderCalendar } from '../../render/calendar';
import { calendarOpenedDays, currentDay, isEventActive, openCalendar } from '../../services/noel/service';
import { getUser } from '../../services/users';
import { COLORS, card, fail, v2 } from '../../ui/containers';

export const data = new SlashCommandBuilder().setName('calendrier').setDescription('Ouvre la case du jour du calendrier de l’Avent.');

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const uid = interaction.user.id;
    getUser(uid, interaction.user.username);
    if (!isEventActive()) {
        await interaction.reply(fail(currentDay() < 1 ? 'Le calendrier ouvrira avec l’event de Noël.' : 'Le calendrier de l’Avent est terminé.') as never);
        return;
    }
    const res = openCalendar(uid);
    const png = await renderCalendar(currentDay(), calendarOpenedDays(uid));
    await interaction.reply(v2(card({
        title: '🎁 Calendrier de l’Avent',
        description: res.ok ? `**Jour ${res.day}** : tu gagnes **${res.text}** !` : '📅 Tu as déjà ouvert la case d’aujourd’hui. Reviens demain !',
        color: res.ok ? COLORS.noel : COLORS.grey,
        image: 'calendrier.png',
    }), { ephemeral: true, files: [new AttachmentBuilder(png, { name: 'calendrier.png' })] }) as never);
}