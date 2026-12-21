-- 001_shelem_schema.sql
-- Unified PostgreSQL schema for Shah Shelem Live (zero mock seed data).
-- Run alongside /wallet-service/migrations/001_wallet_ledger.sql when enabling BEP-20 custody.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    handle                  TEXT NOT NULL UNIQUE CHECK (handle ~ '^@[A-Za-z0-9_]{5,24}$'),
    display_name            TEXT NOT NULL,
    email                   TEXT,
    google_sub              TEXT UNIQUE,
    phone                   TEXT,
    phone_verified          BOOLEAN NOT NULL DEFAULT false,
    wallet_address          TEXT NOT NULL UNIQUE,
    is_vip                  BOOLEAN NOT NULL DEFAULT false,
    coins                   BIGINT NOT NULL DEFAULT 0 CHECK (coins >= 0),
    -- Stored in micro-USDT (1 USDT = 1,000,000 micro-USDT) to avoid floating-point errors
    usdt_micro              BIGINT NOT NULL DEFAULT 0 CHECK (usdt_micro >= 0),
    level                   INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
    xp                      INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
    default_wins            INTEGER NOT NULL DEFAULT 0 CHECK (default_wins >= 0),
    default_losses          INTEGER NOT NULL DEFAULT 0 CHECK (default_losses >= 0),
    league_points_weekly    INTEGER NOT NULL DEFAULT 0 CHECK (league_points_weekly >= 0),
    league_points_monthly   INTEGER NOT NULL DEFAULT 0 CHECK (league_points_monthly >= 0),
    league_points_seasonal  INTEGER NOT NULL DEFAULT 0 CHECK (league_points_seasonal >= 0),
    verified_referrals      INTEGER NOT NULL DEFAULT 0 CHECK (verified_referrals >= 0),
    pending_referrals       INTEGER NOT NULL DEFAULT 0 CHECK (pending_referrals >= 0),
    unlocked_honors         TEXT[] NOT NULL DEFAULT '{}',
    claimed_honor_rewards   TEXT[] NOT NULL DEFAULT '{}',
    referred_by_user_id     UUID REFERENCES users(id),
    referral_code           TEXT NOT NULL UNIQUE,
    referral_verified_paid  BOOLEAN NOT NULL DEFAULT false,
    allow_friend_spectate   BOOLEAN NOT NULL DEFAULT true,
    privacy_hide_phone      BOOLEAN NOT NULL DEFAULT true,
    privacy_hide_email      BOOLEAN NOT NULL DEFAULT true,
    privacy_hide_full_name  BOOLEAN NOT NULL DEFAULT true,
    daily_streak_day        INTEGER NOT NULL DEFAULT 1 CHECK (daily_streak_day BETWEEN 1 AND 15),
    daily_claimed_days      INTEGER[] NOT NULL DEFAULT '{}',
    last_daily_claim_date   DATE,
    last_played_date        DATE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
    token_sha256    TEXT PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at      TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS ledger_transactions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tx_hash         TEXT NOT NULL UNIQUE,
    tx_type         TEXT NOT NULL,
    title_fa        TEXT NOT NULL,
    asset           TEXT NOT NULL CHECK (asset IN ('COINS', 'USDT')),
    amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0), -- COINS exact, USDT in micro-USDT
    fee_minor       BIGINT NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
    from_account    TEXT NOT NULL,
    to_account      TEXT NOT NULL,
    note            TEXT,
    idempotency_key TEXT UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ledger_from ON ledger_transactions(from_account, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_to ON ledger_transactions(to_account, created_at DESC);

CREATE TABLE IF NOT EXISTS match_escrows (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    table_id        TEXT,
    table_title     TEXT NOT NULL,
    currency        TEXT NOT NULL CHECK (currency IN ('COINS', 'USDT')),
    entry_minor     BIGINT NOT NULL CHECK (entry_minor > 0),
    settled         BOOLEAN NOT NULL DEFAULT false,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS custom_tables (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invite_code         TEXT NOT NULL UNIQUE,
    host_user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    host_handle         TEXT NOT NULL,
    title               TEXT NOT NULL,
    media_mode          TEXT NOT NULL CHECK (media_mode IN ('REQUIRED', 'OFF', 'OPTIONAL')),
    joker_mode          BOOLEAN NOT NULL DEFAULT true,
    target_score        INTEGER NOT NULL CHECK (target_score BETWEEN 100 AND 2000),
    currency_mode       TEXT NOT NULL CHECK (currency_mode IN ('COINS', 'USDT', 'EITHER')),
    entry_coins         BIGINT NOT NULL DEFAULT 0 CHECK (entry_coins >= 0),
    entry_usdt_micro    BIGINT NOT NULL DEFAULT 0 CHECK (entry_usdt_micro >= 0),
    anti_cheat          BOOLEAN NOT NULL DEFAULT false,
    is_public           BOOLEAN NOT NULL DEFAULT false,
    password_hash       TEXT,
    max_players         INTEGER NOT NULL DEFAULT 4,
    players_online      INTEGER NOT NULL DEFAULT 1,
    active              BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_custom_tables_public ON custom_tables(is_public, active, created_at DESC);

CREATE TABLE IF NOT EXISTS p2p_orders (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seller_handle           TEXT NOT NULL,
    seller_name             TEXT NOT NULL,
    side                    TEXT NOT NULL CHECK (side IN ('SELL', 'BUY')),
    asset                   TEXT NOT NULL CHECK (asset IN ('COINS', 'USDT')),
    amount_minor            BIGINT NOT NULL CHECK (amount_minor > 0),
    price_per_unit_toman    BIGINT NOT NULL CHECK (price_per_unit_toman > 0),
    total_price_toman       BIGINT NOT NULL CHECK (total_price_toman > 0),
    note                    TEXT,
    status                  TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'COMPLETED', 'CANCELLED')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_p2p_orders_status ON p2p_orders(status, created_at DESC);

CREATE TABLE IF NOT EXISTS cheat_reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id            TEXT NOT NULL,
    video_audit_id      TEXT,
    table_name          TEXT NOT NULL,
    suspect_name        TEXT NOT NULL,
    reason              TEXT NOT NULL,
    anti_cheat_match    BOOLEAN NOT NULL DEFAULT false,
    status              TEXT NOT NULL DEFAULT 'PENDING_SUPPORT_REVIEW',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
