// DESTINATION: niveau/src/commands/core/boutique.ts
import { ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { BOOST_BUY_COOLDOWN_MS, BOOST_PRICE, BoostKind, buyBoost } from '../../services/economy';
import { getUser } from '../../services/users';
import { COLORS, card, row, v2, v2Edit } from '../../ui/containers';
import { fmt } from '../../utils/time';
import { money, ts } from '../_shared';

const PREFIX = 'shop:';

export const data = new SlashCommandBuilder().setName('boutique').setDescription('Achète un boost X2 XP ou X2 starss (1 heure).');

function view(userId: string, notice?: string) {
    const u = getUser(userId);
    const now = Date.now();
    const line = (name: string, until: number, lastBuy: number) => {
        const active = until > now ? `✅ actif jusqu’à ${ts(until)}` : '⚪ inactif';
        const cd = lastBuy + BOOST_BUY_COOLDOWN_MS > now ? ` · rachat possible ${ts(lastBuy + BOOST_BUY_COOLDOWN_MS)}` : '';
        return { name: `${name} — ${money(BOOST_PRICE)} / 1 h`, value: `${active}${cd}` };
    };
    return card({
        title: '🛒 Boutique',
        description: `${notice ? `${notice}\n\n` : ''}Ton solde : **${money(u.starss)}**`,
        color: COLORS.warn,
        fields: [line('⚡ Boost X2 XP', u.xp_boost_until, u.last_buy_xp_boost_ms), line('💰 Boost X2 starss', u.starss_boost_until, u.last_buy_starss_boost_ms)],
        footer: 'Chaque boost est achetable une fois toutes les 3 h. Le bonus de groupe se cumule avec le boost.',
        rows: [row(
            new ButtonBuilder().setCustomId(`${PREFIX}buy:xp`).setLabel('Boost X2 XP').setEmoji('⚡').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`${PREFIX}buy:starss`).setLabel('Boost X2 starss').setEmoji('💰').setStyle(ButtonStyle.Success),
        )] as never,
    });
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    getUser(interaction.user.id, interaction.user.username);
    await interaction.reply(v2(view(interaction.user.id), { ephemeral: true }) as never);
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    const kind = interaction.customId.split(':')[2] as BoostKind;
    const res = buyBoost(interaction.user.id, kind);
    let notice: string;
    if (res.ok) notice = `✅ Boost X2 ${kind === 'xp' ? 'XP' : 'starss'} activé jusqu’à ${ts(res.until)} !`;
    else if (res.reason === 'cooldown') notice = `⏳ Tu pourras racheter ce boost ${ts(res.retryAt)}.`;
    else notice = `❌ Il te manque **${fmt(res.missing)} starss**.`;
    await interaction.update(v2Edit(view(interaction.user.id, notice)) as never);
}
