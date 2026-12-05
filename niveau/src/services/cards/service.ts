import db from '../../database/database';
import { totalXpToReach } from '../../config/ranks';
import { getActiveQuests, getCompletedKeys, getQuestStats } from '../quests/service';
import { QUEST_BY_KEY } from '../quests/definitions';
import { CARD_BY_KEY, CARD_CATALOG, CardDefinition, CardRequirement } from './catalog';
import { getUser, setColumns } from '../users';

interface CardStatsRow {
    eligible_voice_minutes: number;
    images: number;
    gifs: number;
    reactions: number;
}

export interface OwnedCard {
    definition: CardDefinition;
    owned: boolean;
}

export interface CardCollection {
    cards: OwnedCard[];
    selected: string[];
}

export function trackCardMedia(userId: string, images: number, gifs: number): void {
    if (images <= 0 && gifs <= 0) return;
    db.prepare(`
        INSERT INTO user_card_stats (user_id, images, gifs)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            images = user_card_stats.images + excluded.images,
            gifs = user_card_stats.gifs + excluded.gifs
    `).run(userId, Math.max(0, Math.trunc(images)), Math.max(0, Math.trunc(gifs)));
}

export function trackEligibleVoiceMinute(userId: string): void {
    db.prepare(`
        INSERT INTO user_card_stats (user_id, eligible_voice_minutes)
        VALUES (?, 1)
        ON CONFLICT(user_id) DO UPDATE SET eligible_voice_minutes = user_card_stats.eligible_voice_minutes + 1
    `).run(userId);
}

const insertCardReactionMessage = db.prepare('INSERT OR IGNORE INTO user_card_reaction_messages (user_id, message_id) VALUES (?, ?)');
const incrementCardReactionCount = db.prepare(`
    INSERT INTO user_card_stats (user_id, reactions)
    VALUES (?, 1)
    ON CONFLICT(user_id) DO UPDATE SET reactions = user_card_stats.reactions + 1
`);
const trackCardReactionTransaction = db.transaction((userId: string, messageId: string) => {
    if (insertCardReactionMessage.run(userId, messageId).changes > 0) incrementCardReactionCount.run(userId);
});

export function trackCardReaction(userId: string, messageId: string): void {
    getUser(userId);
    trackCardReactionTransaction(userId, messageId);
}

export function recordStaffReply(userId: string, authorId: string, authorRoleIds: ReadonlySet<string>): void {
    const matches = CARD_CATALOG.filter((entry) => {
        const requirement = entry.requirement;
        return (requirement.kind === 'staffReply' && authorRoleIds.has(requirement.roleId))
            || (requirement.kind === 'directReply' && authorId === requirement.userId);
    });
    if (!matches.length) return;

    getUser(userId);
    const insert = db.prepare('INSERT OR IGNORE INTO user_card_unlocks (user_id, card_key, unlocked_at) VALUES (?, ?, ?)');
    db.transaction(() => {
        for (const entry of matches) insert.run(userId, entry.key, Date.now());
    })();
}

function isReached(requirement: CardRequirement, stats: {
    userId: string;
    messages: number;
    voiceMinutes: number;
    images: number;
    gifs: number;
    reactions: number;
    xp: number;
    starss: number;
    rankIndex: number;
    roleIds: ReadonlySet<string>;
    completedQuestKeys: ReadonlySet<string>;
    completedQuestRarities: ReadonlySet<string>;
    unlockedStaffRoleIds: ReadonlySet<string>;
    unlockedDirectReplyUserIds: ReadonlySet<string>;
    noelAchievements: ReadonlySet<string>;
}): boolean {
    switch (requirement.kind) {
        case 'messages': return stats.messages >= requirement.threshold;
        case 'voiceMinutes': return stats.voiceMinutes >= requirement.threshold;
        case 'images': return stats.images >= requirement.threshold;
        case 'gifs': return stats.gifs >= requirement.threshold;
        case 'reactions': return stats.reactions >= requirement.threshold;
        case 'xp': return stats.xp >= requirement.threshold;
        case 'starss': return stats.starss >= requirement.threshold;
        case 'quest': return stats.completedQuestKeys.has(requirement.questKey);
        case 'questRarity': return stats.completedQuestRarities.has(requirement.rarity);
        case 'rank': return stats.rankIndex >= requirement.rankIndex;
        case 'role': return stats.roleIds.has(requirement.roleId);
        case 'account': return stats.userId === requirement.userId;
        case 'directReply': return stats.unlockedDirectReplyUserIds.has(requirement.userId);
        case 'staffReply': return stats.unlockedStaffRoleIds.has(requirement.roleId);
        case 'noel': return stats.noelAchievements.has(requirement.questKey);
    }
}

function selectedCards(userId: string): string[] {
    const user = getUser(userId);
    let values: unknown;
    try {
        values = JSON.parse(user.shown_achievements) as unknown;
    } catch (error) {
        throw new Error(`Sélection de cartes invalide pour ${userId}`, { cause: error });
    }
    if (!Array.isArray(values) || !values.every((value) => typeof value === 'string')) {
        throw new Error(`Sélection de cartes invalide pour ${userId}`);
    }
    return values;
}

export function getCardCollection(
    userId: string,
    roleIds: ReadonlySet<string> = new Set(),
    initializeQuests = false,
): CardCollection {
    if (initializeQuests) getActiveQuests(userId);
    const quests = getQuestStats(userId);
    const user = getUser(userId);
    db.prepare('INSERT OR IGNORE INTO user_card_stats (user_id) VALUES (?)').run(userId);
    const cardStats = db.prepare('SELECT eligible_voice_minutes, images, gifs, reactions FROM user_card_stats WHERE user_id = ?').get(userId) as CardStatsRow;
    const unlockedCards = new Set((db.prepare('SELECT card_key FROM user_card_unlocks WHERE user_id = ?').all(userId) as Array<{ card_key: string }>).map((row) => row.card_key));
    const noelAchievements = new Set((db.prepare('SELECT quest_key FROM noel_achievements WHERE user_id = ?').all(userId) as Array<{ quest_key: string }>).map((row) => row.quest_key));
    const completedQuestKeys = new Set(getCompletedKeys(userId).map((row) => row.quest_key));
    const unlockedStaffRoleIds = new Set(CARD_CATALOG
        .filter((entry) => entry.requirement.kind === 'staffReply' && unlockedCards.has(entry.key))
        .map((entry) => entry.requirement.kind === 'staffReply' ? entry.requirement.roleId : ''));
    const unlockedDirectReplyUserIds = new Set(CARD_CATALOG
        .filter((entry) => entry.requirement.kind === 'directReply' && unlockedCards.has(entry.key))
        .map((entry) => entry.requirement.kind === 'directReply' ? entry.requirement.userId : ''));
    const completedQuestRarities = new Set(
        Object.entries(quests.byRarity)
            .filter(([, value]) => value.total > 0 && value.done === value.total)
            .map(([rarity]) => rarity),
    );

    const stats = {
        userId,
        messages: user.messages,
        voiceMinutes: cardStats.eligible_voice_minutes,
        images: cardStats.images,
        gifs: cardStats.gifs,
        reactions: cardStats.reactions,
        xp: totalXpToReach(user.level) + user.xp + user.pending_xp,
        starss: user.starss,
        rankIndex: user.rank_index,
        roleIds,
        completedQuestKeys,
        completedQuestRarities,
        unlockedStaffRoleIds,
        unlockedDirectReplyUserIds,
        noelAchievements,
    };
    const cards = CARD_CATALOG.map((definition) => ({
        definition,
        owned: isReached(definition.requirement, stats),
    }));

    const ownership = new Set(cards.filter((entry) => entry.owned).map((entry) => entry.definition.key));
    const previous = selectedCards(userId);
    const migrated = previous.map((key) => {
        if (CARD_BY_KEY.has(key)) return key;
        const quest = QUEST_BY_KEY.get(key);
        return quest ? `quest-task:${key}` : key;
    });
    const selected = [...new Set(migrated.filter((key) => ownership.has(key)))].slice(0, 3);
    if (JSON.stringify(previous) !== JSON.stringify(selected)) {
        setColumns(userId, { shown_achievements: JSON.stringify(selected) });
    }

    return { cards, selected };
}

export function setSelectedCards(userId: string, cardKeys: string[]): void {
    setColumns(userId, { shown_achievements: JSON.stringify([...new Set(cardKeys)].slice(0, 3)) });
}
