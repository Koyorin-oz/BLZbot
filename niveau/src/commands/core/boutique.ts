// DESTINATION: niveau/src/commands/core/boutique.ts
import { AttachmentBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { BOOST_BUY_COOLDOWN_MS, BOOST_PRICE, BoostKind, buyBoost } from '../../services/economy';
import { getUser, UserRow } from '../../services/users';
import { renderShop, ShopItemInput, ShopState } from '../../render/shop';
import { COLORS, card, v2, v2Edit } from '../../ui/containers';
import { fmt, fmtDuration } from '../../utils/time';

const PREFIX = 'shop:';

export const data = new SlashCommandBuilder().setName('boutique').setDescription('Achète un boost X2 XP ou X2 starss (1 heure).');

interface ShopEntry { kind: BoostKind; name: string; emoji: string; slug: ShopItemInput['slug']; until: number; lastBuy: number }

const entries = (u: UserRow): ShopEntry[] => [
    { kind: 'xp', name: 'Boost X2 XP', emoji: '⚡', slug: 'icon-boost-xp', until: u.xp_boost_until, lastBuy: u.last_buy_xp_boost_ms },
    { kind: 'starss', name: 'Boost X2 starss', emoji: '💰', slug: 'icon-boost-starss', until: u.starss_boost_until, lastBuy: u.last_buy_starss_boost_ms },
];

/** État d'un article : le bouton d'achat est désactivé quand l'état est « cooldown » ou « poor ». */
export function shopState(balance: number, lastBuy: number, now = Date.now()): ShopState {
    if (lastBuy + BOOST_BUY_COOLDOWN_MS > now) return 'cooldown';
    if (balance < BOOST_PRICE) return 'poor';
    return 'ready';
}

export async function shopView(userId: string, notice?: string) {
    const u = getUser(userId);
    const now = Date.now();
    const items: ShopItemInput[] = entries(u).map((e) => {
        const state = shopState(u.starss, e.lastBuy, now);
        const active = e.until > now;
        const detail = state === 'cooldown'
            ? `Rachat possible dans ${fmtDuration(e.lastBuy + BOOST_BUY_COOLDOWN_MS - now)}`
            : state === 'poor' ? `Il te manque ${fmt(BOOST_PRICE - u.starss)} starss` : active ? `Actif encore ${fmtDuration(e.until - now)} · l’achat s’ajoute` : 'Prêt à l’achat';
        return { slug: e.slug, name: e.name, price: BOOST_PRICE, state: state === 'ready' && active ? 'active' : state, detail };
    });
    const png = await renderShop(u.starss, items);
    const sections = entries(u).map((e, i) => {
        const state = shopState(u.starss, e.lastBuy, now);
        const label = state === 'ready' ? 'Acheter' : state === 'poor' ? 'Fonds insuffisants' : `Dans ${fmtDuration(e.lastBuy + BOOST_BUY_COOLDOWN_MS - now)}`;
        return {
            text: `**${e.emoji} ${e.name}**\n${fmt(BOOST_PRICE)} starss · 1 h\n-# ${items[i].detail}`,
            button: new ButtonBuilder()
                .setCustomId(`${PREFIX}buy:${e.kind}`)
                .setLabel(label)
                .setStyle(state === 'ready' ? ButtonStyle.Success : ButtonStyle.Secondary)
                .setDisabled(state !== 'ready'),
        };
    });
    return {
        container: card({
            image: 'boutique.png',
            imageAlt: `Boutique — solde ${fmt(u.starss)} starss. ${items.map((i) => `${i.name} : ${i.detail}`).join(' ; ')}`,
            description: notice,
            sections,
            footer: 'Chaque boost est achetable une fois toutes les 3 h. Le bonus de groupe se cumule avec le boost.',
            color: COLORS.warn,
        }),
        files: [new AttachmentBuilder(png, { name: 'boutique.png' })],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    getUser(interaction.user.id, interaction.user.username);
    const { container, files } = await shopView(interaction.user.id);
    await interaction.reply(v2(container, { ephemeral: true, files }) as never);
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction): Promise<void> {
    await interaction.deferUpdate();
    const kind = interaction.customId.split(':')[2] as BoostKind;
    const res = buyBoost(interaction.user.id, kind);
    let notice: string;
    if (res.ok) notice = `✅ Boost X2 ${kind === 'xp' ? 'XP' : 'starss'} activé pour 1 heure !`;
    else if (res.reason === 'cooldown') notice = `⏳ Tu pourras racheter ce boost dans ${fmtDuration(res.retryAt - Date.now())}.`;
    else notice = `❌ Il te manque **${fmt(res.missing)} starss**.`;
    const { container, files } = await shopView(interaction.user.id, notice);
    await interaction.editReply(v2Edit(container, { files }) as never);
}