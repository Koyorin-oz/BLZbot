// DESTINATION: niveau/src/database/schema.ts
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL DEFAULT 'unknown',
    xp INTEGER NOT NULL DEFAULT 0,            -- XP dans le niveau en cours
    level INTEGER NOT NULL DEFAULT 0,
    rank_index INTEGER NOT NULL DEFAULT 0,
    pending_xp INTEGER NOT NULL DEFAULT 0,    -- XP de récompense mise de côté quand on est bloqué
    starss INTEGER NOT NULL DEFAULT 0,
    tp INTEGER NOT NULL DEFAULT 0,            -- Teams Points individuels
    messages INTEGER NOT NULL DEFAULT 0,
    voice_minutes INTEGER NOT NULL DEFAULT 0,
    images INTEGER NOT NULL DEFAULT 0,
    minigames_won INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    streak_record INTEGER NOT NULL DEFAULT 0,
    streak_validated_date TEXT,               -- dernier jour validé (YYYY-MM-DD, Paris)
    streak_today_date TEXT,
    streak_today_messages INTEGER NOT NULL DEFAULT 0,
    streak_today_voice INTEGER NOT NULL DEFAULT 0,
    xp_boost_until INTEGER NOT NULL DEFAULT 0,
    starss_boost_until INTEGER NOT NULL DEFAULT 0,
    last_pay_ms INTEGER NOT NULL DEFAULT 0,
    last_buy_xp_boost_ms INTEGER NOT NULL DEFAULT 0,
    last_buy_starss_boost_ms INTEGER NOT NULL DEFAULT 0,
    shown_achievements TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS quest_state (
    user_id TEXT NOT NULL,
    rarity TEXT NOT NULL,
    quest_key TEXT NOT NULL,
    progress REAL NOT NULL DEFAULT 0,
    data TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (user_id, rarity)
);
CREATE TABLE IF NOT EXISTS quest_done (
    user_id TEXT NOT NULL,
    quest_key TEXT NOT NULL,
    rarity TEXT NOT NULL,
    done_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, quest_key)
);
CREATE TABLE IF NOT EXISTS quest_reward_adjustments (
    user_id TEXT NOT NULL,
    quest_key TEXT NOT NULL,
    amount INTEGER NOT NULL,
    adjusted_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, quest_key)
);

CREATE TABLE IF NOT EXISTS groups_ (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    owner_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS group_members (
    user_id TEXT PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES groups_(id) ON DELETE CASCADE,
    joined_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

-- Préférences de notifications (/parametres). Pas de ligne = ACTIVÉ (comportement historique : défaut 1).
CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (user_id, key)
);

-- ───────── Event Noël ─────────
CREATE TABLE IF NOT EXISTS noel_user (
    user_id TEXT PRIMARY KEY,
    red_stars INTEGER NOT NULL DEFAULT 0,
    calendar_days TEXT NOT NULL DEFAULT '[]',
    distributed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS noel_slots (
    user_id TEXT NOT NULL,
    slot INTEGER NOT NULL,
    quest_key TEXT NOT NULL,
    progress REAL NOT NULL DEFAULT 0,
    data TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (user_id, slot)
);
CREATE TABLE IF NOT EXISTS noel_achievements (
    user_id TEXT NOT NULL,
    quest_key TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, quest_key)
);
CREATE TABLE IF NOT EXISTS user_card_stats (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    eligible_voice_minutes INTEGER NOT NULL DEFAULT 0,
    images INTEGER NOT NULL DEFAULT 0,
    gifs INTEGER NOT NULL DEFAULT 0,
    reactions INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS user_card_reaction_messages (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL,
    PRIMARY KEY (user_id, message_id)
);
CREATE TABLE IF NOT EXISTS user_card_unlocks (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_key TEXT NOT NULL,
    unlocked_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, card_key)
);
CREATE TABLE IF NOT EXISTS error_reports (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    level TEXT NOT NULL,
    error_name TEXT NOT NULL,
    message TEXT NOT NULL,
    stack TEXT NOT NULL,
    source_file TEXT,
    user_id TEXT,
    username TEXT,
    guild_id TEXT,
    guild_name TEXT,
    channel_id TEXT,
    channel_name TEXT,
    command_name TEXT,
    source TEXT
);
CREATE INDEX IF NOT EXISTS idx_error_reports_created_at ON error_reports(created_at DESC);
CREATE TABLE IF NOT EXISTS noel_common (
    day INTEGER PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'open',   -- open | success | failed
    data TEXT NOT NULL DEFAULT '{}',
    message_id TEXT
);
CREATE TABLE IF NOT EXISTS noel_common_users (
    day INTEGER NOT NULL,
    kind TEXT NOT NULL,                    -- 'writer' | 'calendar'
    user_id TEXT NOT NULL,
    PRIMARY KEY (day, kind, user_id)
);

-- ───────── Rôle VIP des boosters (/role-vip) ─────────
CREATE TABLE IF NOT EXISTS vip_roles (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS vip_role_saves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL,
    saved_at INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_vip_role_saves_owner_action_time
    ON vip_role_saves(guild_id, user_id, action, saved_at DESC);

-- ───────── Statistiques d'activité ─────────
CREATE TABLE IF NOT EXISTS stats_message_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    user_id TEXT NOT NULL,
    occurred_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stats_message_events_guild_time
    ON stats_message_events(guild_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_stats_message_events_guild_channel_time
    ON stats_message_events(guild_id, channel_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_stats_message_events_guild_user_time
    ON stats_message_events(guild_id, user_id, occurred_at);

CREATE TABLE IF NOT EXISTS stats_voice_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    user_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stats_voice_events_guild_time
    ON stats_voice_events(guild_id, started_at);
CREATE INDEX IF NOT EXISTS idx_stats_voice_events_guild_channel_time
    ON stats_voice_events(guild_id, channel_id, started_at);
CREATE INDEX IF NOT EXISTS idx_stats_voice_events_guild_user_time
    ON stats_voice_events(guild_id, user_id, started_at);

-- ───────── Temp Voice ─────────
CREATE TABLE IF NOT EXISTS private_voice_room_prefs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    updated_ms INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS tempvoice_rooms (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    panel_message_id TEXT,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tempvoice_owner ON tempvoice_rooms(guild_id, owner_id);
`;