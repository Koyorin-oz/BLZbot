// DESTINATION: niveau/src/config/env.ts
/**
 * Accès typé aux variables d'environnement (lues paresseusement : le .env est
 * chargé dans bootstrap/load-env.ts avant tout autre import).
 */
const opt = (key: string): string | null => {
    const v = String(process.env[key] ?? '').trim();
    return v || null;
};

export const env = {
    get token(): string | null { return opt('BOT_TOKEN'); },
    get clientId(): string | null { return opt('CLIENT_ID'); },
    get guildId(): string | null { return opt('GUILD_ID'); },
    get channels() {
        return {
            levelUp: opt('LEVEL_UP_CHANNEL'),
            rankUp: opt('RANK_UP_CHANNEL'),
            streak: opt('STREAK_CHANNEL'),
            quest: opt('QUEST_CHANNEL'),
            /** Salon « médias » (quête : envoyer une image dans médias). */
            medias: opt('MEDIAS_CHANNEL'),
            /** Salon général (quêtes communes de Noël + annonces). */
            general: opt('GENERAL_CHANNEL'),
            /** Salon « quête commune » de l'event Noël. */
            noelCommon: opt('NOEL_COMMON_CHANNEL'),
        };
    },
    /** Début de l'event Noël (jour 1), format YYYY-MM-DD, fuseau Paris. */
    get noelStart(): string { return opt('NOEL_START') ?? '2026-12-01'; },
    get noelRoleStar(): string { return opt('NOEL_ROLE_STAR_NAME') ?? 'Étoile de Noël'; },
    get noelRoleKing(): string { return opt('NOEL_ROLE_KING_NAME') ?? 'Roi de Noël'; },
    /** Rôle sous lequel les rôles VIP des boosters sont placés (par défaut : le rôle « Server Booster » du serveur). */
    get vipRoleAnchorId(): string | null { return opt('VIP_ROLE_ANCHOR_ID'); },
    get isInsider(): boolean {
        return ['1', 'true', 'yes', 'on'].includes(String(process.env.BLZ_INSIDER_MODE || '').toLowerCase());
    },
    get skipDeployOnStart(): boolean {
        return ['1', 'true', 'yes'].includes(String(process.env.SKIP_SLASH_DEPLOY_ON_START || '').toLowerCase());
    },
};