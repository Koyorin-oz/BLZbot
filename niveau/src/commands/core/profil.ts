// DESTINATION: niveau/src/commands/core/profil.ts
import {
    ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonInteraction, ButtonStyle, ChatInputCommandInteraction,
    Client, Guild, SlashCommandBuilder, StringSelectMenuBuilder, StringSelectMenuInteraction,
} from 'discord.js';
import { RANKS, isLastRank, rankMaxLevel } from '../../config/ranks';
import { getGroupInfo, getGroupOfUser } from '../../services/groups';
import { evaluateConditions, isBlocked, promote } from '../../services/progression';
import { QUEST_BY_KEY, QuestDef, RARITIES, RARITY_META, REROLL_PRICE, Rarity } from '../../services/quests/definitions';
import { getActiveQuests, getCompletedKeys, getQuestStats, rerollQuest } from '../../services/quests/service';
import { INDIVIDUAL_BY_KEY } from '../../services/noel/config';
import { getAchievements } from '../../services/noel/service';
import { getUser, setColumns } from '../../services/users';
import { renderProfile, achievementTitle } from '../../render/profile';
import { renderRankMap } from '../../render/rankmap';
import { renderQuests } from '../../render/quests';
import { renderGroup } from '../../render/group';
import { COLORS, card, fail, row, v2, v2Edit } from '../../ui/containers';
import { userAvatars } from '../../utils/discord';
import { fmt } from '../../utils/time';
import { hexToInt, money } from '../_shared';

const PREFIX = 'prof:';

export const data = new SlashCommandBuilder()
    .setName('profil')
    .setDescription('Affiche ton profil : rang, niveau, streak, groupe et succès.')
    .addUserOption((o) => o.setName('membre').setDescription('Le membre dont tu veux voir le profil'));

function profileButtons(targetId: string, viewerId: string, user: ReturnType<typeof getUser>) {
    const rows: Array<ActionRowBuilder<ButtonBuilder>> = [
        row(
            new ButtonBuilder().setCustomId(`${PREFIX}quests:${targetId}`).setLabel('Quêtes').setEmoji('📜').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`${PREFIX}ach:${targetId}`).setLabel('Succès').setEmoji('🏅').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`${PREFIX}group:${targetId}`).setLabel('Groupe').setEmoji('👥').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`${PREFIX}map:${targetId}`).setLabel('Carte des rangs').setEmoji('🗺️').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId(`${PREFIX}refresh:${targetId}`).setLabel('Rafraîchir').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
        ),
    ];
    if (targetId === viewerId && user.rank_index > 0 && !isLastRank(user.rank_index)) {
        rows.push(row(
            new ButtonBuilder()
                .setCustomId(`${PREFIX}rank:${targetId}`)
                .setLabel(isBlocked(user) ? `Passer ${RANKS[user.rank_index + 1].name}` : 'Conditions du prochain rang')
                .setEmoji('⬆️')
                .setStyle(isBlocked(user) ? ButtonStyle.Success : ButtonStyle.Secondary),
        ));
    }
    return rows;
}

export async function profileView(client: Client, guild: Guild | null, targetId: string, viewerId: string) {
    const target = await client.users.fetch(targetId).catch(() => null);
    const member = guild?.members.cache.get(targetId);
    const name = member?.displayName ?? target?.globalName ?? target?.username ?? getUser(targetId).username;
    const user = getUser(targetId, name);
    const g = getGroupOfUser(targetId);
    let shown: string[] = [];
    try { shown = JSON.parse(user.shown_achievements) as string[]; } catch { /* valeur invalide */ }
    const png = await renderProfile({
        user, displayName: name, avatarUrl: target?.displayAvatarURL({ extension: 'png', size: 256 }) ?? '',
        group: g ? getGroupInfo(g.id) ?? null : null, achievements: shown.slice(0, 3),
    });
    return {
        container: card({ image: 'profil.png', color: hexToInt(RANKS[user.rank_index].color), rows: profileButtons(targetId, viewerId, user) }),
        files: [new AttachmentBuilder(png, { name: 'profil.png' })],
    };
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply();
    const target = interaction.options.getUser('membre') ?? interaction.user;
    if (target.bot) { await interaction.editReply(fail('Les bots n’ont pas de profil.', { ephemeral: false }) as never); return; }
    const { container, files } = await profileView(interaction.client, interaction.guild, target.id, interaction.user.id);
    await interaction.editReply(v2(container, { files }) as never);
}

// ───────────── Vues (boutons) ─────────────

function fmtProgress(def: QuestDef, p: number): string {
    if (def.kind === 'voice_total' || def.kind === 'voice_session') return `${(p / 60).toFixed(1)} h / ${(def.goal / 60).toFixed(0)} h`;
    return `${fmt(Math.min(p, def.goal))} / ${fmt(def.goal)}`;
}
const rewardText = (def: QuestDef): string => (def.reward.starss ? money(def.reward.starss) : `${fmt(def.reward.xp ?? 0)} XP`);

export async function questsView(targetId: string, name: string, canReroll: boolean, notice?: string) {
    const stats = getQuestStats(targetId);
    const active = getActiveQuests(targetId);
    const rows: Array<ActionRowBuilder<ButtonBuilder>> = [];
    if (canReroll) {
        const list = RARITIES.filter((r) => active[r]);
        for (let i = 0; i < list.length; i += 3) {
            rows.push(row(...list.slice(i, i + 3).map((r) => new ButtonBuilder()
                .setCustomId(`${PREFIX}reroll:${targetId}:${r}`)
                .setLabel(`Changer ${RARITY_META[r].label} (${fmt(REROLL_PRICE)})`)
                .setStyle(ButtonStyle.Secondary))));
        }
    }
    rows.push(row(new ButtonBuilder()
        .setCustomId(`${PREFIX}refresh-quests:${targetId}`)
        .setLabel('Rafraîchir')
        .setEmoji('🔄')
        .setStyle(ButtonStyle.Secondary)));
    const png = await renderQuests({
        name,
        totalPct: stats.totalPct,
        totalDone: RARITIES.reduce((n, r) => n + stats.byRarity[r].done, 0),
        total: RARITIES.reduce((n, r) => n + stats.byRarity[r].total, 0),
        rows: RARITIES.map((r) => {
            const meta = RARITY_META[r];
            const s2 = stats.byRarity[r];
            const a = active[r];
            return {
                rarity: r, label: meta.label, color: ({ commune: '#9CA3AF', rare: '#3B82F6', epique: '#A855F7', legendaire: '#F59E0B', mythique: '#EF4444', star: '#FACC15' } as Record<string, string>)[r],
                title: a?.def.title ?? null, progress: a?.progress ?? 0, goal: a?.def.goal ?? 1,
                progressText: a ? fmtProgress(a.def, a.progress) : '', rewardText: a ? rewardText(a.def) : '', done: s2.done, total: s2.total,
            };
        }),
    });
    const alt = RARITIES.map((r) => `${RARITY_META[r].label} : ${active[r] ? `${active[r]!.def.title} (${fmtProgress(active[r]!.def, active[r]!.progress)})` : 'terminée'}`).join(' ; ');
    return {
        container: card({
            image: 'quetes.png', imageAlt: `Quêtes de ${name} — ${stats.totalPct.toFixed(1)} % terminées. ${alt}`,
            description: notice, color: COLORS.main, rows,
            footer: canReroll ? `Changer une quête coûte ${fmt(REROLL_PRICE)} starss et efface sa progression.` : undefined,
        }),
        files: [new AttachmentBuilder(png, { name: 'quetes.png' })],
    };
}

interface OwnedAchievement { key: string; title: string }

function ownedAchievements(userId: string): OwnedAchievement[] {
    const quests = getCompletedKeys(userId).reverse().map((d) => ({ key: d.quest_key, title: QUEST_BY_KEY.get(d.quest_key)?.title ?? d.quest_key }));
    const noel = getAchievements(userId).map((k) => ({ key: `noel:${k}`, title: `🎄 ${INDIVIDUAL_BY_KEY.get(k)?.title ?? k}` }));
    return [...noel, ...quests];
}

export function achievementsView(targetId: string, name: string, editable: boolean, notice?: string) {
    const owned = ownedAchievements(targetId);
    const user = getUser(targetId);
    let shown: string[] = [];
    try { shown = JSON.parse(user.shown_achievements) as string[]; } catch { /* ignore */ }
    const rows: Array<ActionRowBuilder<StringSelectMenuBuilder>> = [];
    if (editable && owned.length) {
        rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId(`${PREFIX}pick:${targetId}`)
                .setPlaceholder('Choisis jusqu’à 3 succès à afficher sur ton profil')
                .setMinValues(0)
                .setMaxValues(Math.min(3, Math.min(owned.length, 25)))
                .addOptions(owned.slice(0, 25).map((a) => ({ label: a.title.slice(0, 100), value: a.key, default: shown.includes(a.key) }))),
        ));
    }
    return card({
        title: `🏅 Succès de ${name}`,
        description: `${notice ? `${notice}\n\n` : ''}${owned.length
            ? owned.slice(0, 20).map((a) => `• ${a.title}${shown.includes(a.key) ? ' ⭐' : ''}`).join('\n') + (owned.length > 20 ? `\n… et ${owned.length - 20} autres` : '')
            : 'Aucun succès pour le moment. Termine des quêtes pour en débloquer !'}`,
        color: COLORS.warn,
        footer: `${owned.length} succès · ⭐ = affiché sur le profil`,
        rows: rows as never,
    });
}

export function rankView(userId: string) {
    const user = getUser(userId);
    if (user.rank_index === 0) {
        return card({
            title: '🪨 Sans rang',
            description: user.level < 5
                ? `Tu es sans rang jusqu’au niveau 4. Le rang **Bronze** et son rôle seront attribués automatiquement au niveau 5.`
                : 'Le rang Bronze sera attribué automatiquement au niveau 5.',
            color: hexToInt(RANKS[0].color),
        });
    }
    if (isLastRank(user.rank_index)) {
        return card({ title: '⭐ Rang STAR', description: 'Tu as atteint le rang maximum. Les niveaux continuent sans limite (30 000 XP par niveau).', color: COLORS.warn });
    }
    const cond = RANKS[user.rank_index].exit!;
    const lines = evaluateConditions(user, cond, getQuestStats(userId));
    const blocked = isBlocked(user);
    const next = RANKS[user.rank_index + 1];
    const purchaseLabel = user.starss >= cond.starss
        ? `Acheter ${next.name} (Il vous restera ${money(user.starss - cond.starss)})`
        : `Acheter ${next.name} (${money(cond.starss)})`;
    return card({
        title: `⬆️ Passage ${RANKS[user.rank_index].name} → ${next.name}`,
        description:
            (blocked
                ? '**Tu as atteint le palier.** Remplis les conditions puis passe au rang suivant. Tant que tu es bloqué, tes messages et ton vocal ne rapportent plus d’XP (les récompenses sont mises de côté).'
                : `Atteins d’abord le **niveau ${rankMaxLevel(user.rank_index)}** (niveau actuel : ${user.level}).`)
            + `\n\n💸 Le passage est payant : **${money(cond.starss)} starss** seront débités si tu confirmes.`
            + `\n\n${lines.map((l) => `${l.ok ? '✅' : '❌'} ${l.label} : **${l.current}** / ${l.required}`).join('\n')}`
            + (user.pending_xp ? `\n\n💤 XP en attente : **${fmt(user.pending_xp)}** (créditée au passage de rang)` : ''),
        color: blocked ? COLORS.ok : COLORS.main,
        rows: [row(new ButtonBuilder()
            .setCustomId(`${PREFIX}promote:${userId}`)
            .setLabel(purchaseLabel)
            .setEmoji('⬆️')
            .setStyle(ButtonStyle.Success)
            .setDisabled(!blocked || lines.some((l) => !l.ok)))] as never,
    });
}

export async function groupViewFor(client: import('discord.js').Client, targetId: string) {
    const g = getGroupOfUser(targetId);
    if (!g) return { container: card({ description: '👥 Ce joueur n’est dans aucun groupe.', color: COLORS.grey }), files: undefined };
    const info = getGroupInfo(g.id)!;
    const avatars = await userAvatars(client, info.members.map((m) => m.user_id));
    const png = await renderGroup({
        name: info.name, level: info.level, maxLevel: 50, into: info.into, next: info.next, totalTp: info.totalTp, bonusPct: info.level,
        members: info.members.map((m) => ({ name: m.username, tp: m.tp, owner: m.user_id === info.owner_id, avatarUrl: avatars.get(m.user_id) })),
    });
    return {
        container: card({
            image: 'groupe.png', color: COLORS.group,
            imageAlt: `Groupe ${info.name}, niveau ${info.level}, ${fmt(info.totalTp)} TP. Membres : ${info.members.map((m) => `${m.username} (${fmt(m.tp)} TP)`).join(', ')}`,
            footer: info.members.map((m) => `<@${m.user_id}>`).join(' · '),
        }),
        files: [new AttachmentBuilder(png, { name: 'groupe.png' })],
    };
}

export const componentPrefixes = [PREFIX];

export async function handleComponent(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
    const [, action, targetId, extra] = interaction.customId.split(':');
    const self = interaction.user.id === targetId;
    const name = interaction.guild?.members.cache.get(targetId)?.displayName ?? (await interaction.client.users.fetch(targetId).catch(() => null))?.username ?? 'Joueur';
    const eph = { ephemeral: true } as const;

    if (interaction.isStringSelectMenu() && action === 'pick') {
        if (!self) { await interaction.reply(fail('Ce menu ne t’appartient pas.', eph) as never); return; }
        const owned = new Set(ownedAchievements(targetId).map((a) => a.key));
        const picked = interaction.values.filter((v) => owned.has(v)).slice(0, 3);
        setColumns(targetId, { shown_achievements: JSON.stringify(picked) });
        await interaction.update(v2Edit(achievementsView(targetId, name, true, `✅ Succès affichés : ${picked.map(achievementTitle).join(' · ') || 'aucun'}`)) as never);
        return;
    }
    if (!interaction.isButton()) return;

    switch (action) {
        case 'refresh': {
            if (!self) { await interaction.reply(fail('Ce menu ne t’appartient pas.', eph) as never); return; }
            await interaction.deferUpdate();
            const { container, files } = await profileView(interaction.client, interaction.guild, targetId, interaction.user.id);
            await interaction.editReply(v2Edit(container, { files }) as never);
            return;
        }
        case 'quests': {
            await interaction.deferReply({ flags: 64 });
            const { container, files } = await questsView(targetId, name, self);
            await interaction.editReply(v2(container, { files }) as never);
            return;
        }
        case 'refresh-quests': {
            await interaction.deferUpdate();
            const { container, files } = await questsView(targetId, name, self);
            await interaction.editReply(v2Edit(container, { files }) as never);
            return;
        }
        case 'ach': await interaction.reply(v2(achievementsView(targetId, name, self), eph) as never); return;
        case 'group': {
            await interaction.deferReply({ flags: 64 });
            const { container, files } = await groupViewFor(interaction.client, targetId);
            await interaction.editReply(v2(container, { files }) as never);
            return;
        }
        case 'map': {
            await interaction.deferReply({ flags: 64 });
            const png = await renderRankMap(getUser(interaction.user.id).rank_index);
            await interaction.editReply(v2(card({ title: '🗺️ Carte des rangs', image: 'rangs.png', imageAlt: 'Carte de tous les rangs, niveaux et conditions de passage', color: COLORS.main }), { files: [new AttachmentBuilder(png, { name: 'rangs.png' })] }) as never);
            return;
        }
        case 'rank': await interaction.reply(v2(rankView(interaction.user.id), eph) as never); return;
        case 'promote': {
            if (!self) { await interaction.reply(fail('Ce bouton ne t’appartient pas.') as never); return; }
            const res = promote(targetId, getQuestStats(targetId));
            if (!res.ok) { await interaction.update(v2Edit(rankView(targetId)) as never); return; }
            await interaction.update(v2Edit(card({
                title: `🏆 Rang ${RANKS[res.rankIndex].name} atteint !`,
                description: `Tu passes **niveau ${res.level}**.\n💸 **${money(res.starssPaid)} starss** ont été débités.${res.appliedPending ? `\n💤 ${fmt(res.appliedPending)} XP mises de côté ont été créditées.` : ''}`,
                color: COLORS.ok,
            })) as never);
            return;
        }
        case 'reroll': {
            if (!self) { await interaction.reply(fail('Ce bouton ne t’appartient pas.') as never); return; }
            const r = rerollQuest(targetId, extra as Rarity);
            if (!r.ok) {
                const msg = r.reason === 'funds' ? `Il te faut **${money(REROLL_PRICE)}** pour changer de quête.` : r.reason === 'none' ? 'Aucune autre quête disponible dans cette rareté.' : 'Aucune quête active.';
                await interaction.reply(fail(msg) as never);
                return;
            }
            await interaction.deferUpdate();
            const { container, files } = await questsView(targetId, name, true, `🔁 Nouvelle quête : **${r.def.title}**`);
            await interaction.editReply(v2Edit(container, { files }) as never);
            return;
        }
    }
}