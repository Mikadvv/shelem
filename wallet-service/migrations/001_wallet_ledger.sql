-- 001_wallet_ledger.sql
-- Production-grade custodial USDT (BEP-20) double-entry ledger & custody schema
-- Amounts use NUMERIC(38,0) exact integer base units (1 USDT BEP-20 = 10^18 wei-units,
-- 1 BNB = 10^18 wei). Floating-point types are strictly forbidden.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Accounts & HD Deposit Addresses (xpub-only, zero private keys stored)
-- ---------------------------------------------------------------------------
CREATE TABLE accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_ref    TEXT NOT NULL UNIQUE,           -- e.g. user:<uuid> | sys:hot_wallet | sys:fees
    account_type    TEXT NOT NULL CHECK (account_type IN (
                        'USER_AVAILABLE', 'USER_LOCKED', 'SYSTEM_HOT_WALLET',
                        'SYSTEM_FEE_REVENUE', 'SYSTEM_GAS_EXPENSE', 'SYSTEM_CLEARING'
                    )),
    asset           TEXT NOT NULL CHECK (asset IN ('USDT_BEP20', 'BNB')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE hd_key_versions (
    key_version     INTEGER PRIMARY KEY,
    xpub_fingerprint TEXT NOT NULL UNIQUE,          -- SHA-256 fingerprint of master xpub (never xprv)
    network_chain_id BIGINT NOT NULL CHECK (network_chain_id IN (56, 97)), -- BSC mainnet / testnet
    active          BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deposit_addresses (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_ref          TEXT NOT NULL,
    account_id        UUID NOT NULL REFERENCES accounts(id),
    key_version       INTEGER NOT NULL REFERENCES hd_key_versions(key_version),
    derivation_path   TEXT NOT NULL,                -- m/44'/60'/0'/0/{index}
    derivation_index  BIGINT NOT NULL CHECK (derivation_index >= 0),
    address           TEXT NOT NULL UNIQUE CHECK (address ~ '^0x[a-fA-F0-9]{40}$'),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (key_version, derivation_index)
);
CREATE INDEX idx_deposit_addresses_user ON deposit_addresses(user_ref);

-- ---------------------------------------------------------------------------
-- 2. Immutable Double-Entry Journal (Sum of debits MUST equal sum of credits)
-- ---------------------------------------------------------------------------
CREATE TABLE idempotency_keys (
    idempotency_key   TEXT PRIMARY KEY,
    scope             TEXT NOT NULL,                -- transfer_internal | withdraw | deposit_credit
    request_hash      TEXT NOT NULL,                -- SHA-256 of canonical request body
    journal_entry_id  UUID,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE journal_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_type      TEXT NOT NULL CHECK (entry_type IN (
                        'TRANSFER_INTERNAL', 'DEPOSIT_CONFIRMED', 'DEPOSIT_REORG_REVERSAL',
                        'WITHDRAW_HOLD', 'WITHDRAW_SETTLE', 'WITHDRAW_RELEASE',
                        'SWEEP_GAS_EXPENSE', 'WITHDRAW_GAS_EXPENSE', 'ADJUSTMENT'
                    )),
    reference_id    TEXT NOT NULL,
    idempotency_key TEXT UNIQUE,
    metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_journal_entries_ref ON journal_entries(entry_type, reference_id);

CREATE TABLE journal_lines (
    id              BIGSERIAL PRIMARY KEY,
    entry_id        UUID NOT NULL REFERENCES journal_entries(id),
    account_id      UUID NOT NULL REFERENCES accounts(id),
    asset           TEXT NOT NULL CHECK (asset IN ('USDT_BEP20', 'BNB')),
    direction       TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount_minor    NUMERIC(38,0) NOT NULL CHECK (amount_minor > 0),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_journal_lines_account ON journal_lines(account_id, asset, id DESC);
CREATE INDEX idx_journal_lines_entry ON journal_lines(entry_id);

-- Enforce balanced double-entry per (entry_id, asset) at commit time
CREATE OR REPLACE FUNCTION enforce_balanced_journal() RETURNS TRIGGER AS $$
DECLARE
    imbalanced_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO imbalanced_count
    FROM (
        SELECT asset,
               SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END) AS credits,
               SUM(CASE WHEN direction = 'DEBIT'  THEN amount_minor ELSE 0 END) AS debits
        FROM journal_lines
        WHERE entry_id = NEW.entry_id
        GROUP BY asset
        HAVING SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END)
            <> SUM(CASE WHEN direction = 'DEBIT'  THEN amount_minor ELSE 0 END)
    ) t;

    IF imbalanced_count > 0 THEN
        RAISE EXCEPTION 'Unbalanced journal entry %', NEW.entry_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_journal_balanced
AFTER INSERT ON journal_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_balanced_journal();

-- View for live account balances (derived strictly from journal lines)
CREATE VIEW v_account_balances AS
SELECT
    a.id AS account_id,
    a.external_ref,
    a.account_type,
    a.asset,
    COALESCE(SUM(
        CASE WHEN jl.direction = 'CREDIT' THEN jl.amount_minor
             WHEN jl.direction = 'DEBIT'  THEN -jl.amount_minor
             ELSE 0 END
    ), 0)::NUMERIC(38,0) AS balance_minor
FROM accounts a
LEFT JOIN journal_lines jl ON jl.account_id = a.id AND jl.asset = a.asset
GROUP BY a.id, a.external_ref, a.account_type, a.asset;

-- ---------------------------------------------------------------------------
-- 3. On-Chain Deposits & Reorg Checkpoints
-- ---------------------------------------------------------------------------
CREATE TABLE chain_checkpoints (
    chain_id        BIGINT PRIMARY KEY,
    last_block_num  BIGINT NOT NULL,
    last_block_hash TEXT NOT NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE onchain_deposits (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chain_id           BIGINT NOT NULL,
    tx_hash            TEXT NOT NULL,
    log_index          INTEGER NOT NULL,
    block_number       BIGINT NOT NULL,
    block_hash         TEXT NOT NULL,
    token_contract     TEXT NOT NULL,
    to_address         TEXT NOT NULL REFERENCES deposit_addresses(address),
    amount_minor       NUMERIC(38,0) NOT NULL CHECK (amount_minor > 0),
    confirmations      INTEGER NOT NULL DEFAULT 0,
    status             TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'REORGED')),
    credit_entry_id    UUID REFERENCES journal_entries(id),
    reversal_entry_id  UUID REFERENCES journal_entries(id),
    first_seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (chain_id, tx_hash, log_index)
);
CREATE INDEX idx_onchain_deposits_status ON onchain_deposits(status, block_number);

-- ---------------------------------------------------------------------------
-- 4. Sweeper, Gas Funding Queue & Hot Wallet Nonce Serialization
-- ---------------------------------------------------------------------------
CREATE TABLE wallet_nonces (
    chain_id     BIGINT NOT NULL,
    address      TEXT NOT NULL,
    next_nonce   BIGINT NOT NULL CHECK (next_nonce >= 0),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (chain_id, address)
);

CREATE TABLE sweep_jobs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deposit_address  TEXT NOT NULL REFERENCES deposit_addresses(address),
    usdt_amount      NUMERIC(38,0) NOT NULL CHECK (usdt_amount > 0),
    status           TEXT NOT NULL CHECK (status IN (
                         'QUEUED', 'AWAITING_GAS', 'GAS_FUNDED',
                         'BROADCASTED', 'CONFIRMED', 'FAILED'
                     )),
    gas_tx_hash      TEXT,
    sweep_tx_hash    TEXT,
    actual_gas_wei   NUMERIC(38,0),
    error_reason     TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sweep_jobs_status ON sweep_jobs(status, created_at);

-- ---------------------------------------------------------------------------
-- 5. Withdrawals, Allowlists & Dual-Approval Policy State Machine
-- ---------------------------------------------------------------------------
CREATE TABLE withdrawal_allowlist (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_ref      TEXT NOT NULL,
    address       TEXT NOT NULL CHECK (address ~ '^0x[a-fA-F0-9]{40}$'),
    label         TEXT NOT NULL DEFAULT '',
    active_after  TIMESTAMPTZ NOT NULL,             -- 24h cooldown before eligible
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_ref, address)
);

CREATE TABLE withdrawal_requests (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key    TEXT NOT NULL UNIQUE,
    user_ref           TEXT NOT NULL,
    to_address         TEXT NOT NULL CHECK (to_address ~ '^0x[a-fA-F0-9]{40}$'),
    gross_amount_minor NUMERIC(38,0) NOT NULL CHECK (gross_amount_minor > 0),
    fee_amount_minor   NUMERIC(38,0) NOT NULL CHECK (fee_amount_minor >= 0),
    net_amount_minor   NUMERIC(38,0) NOT NULL CHECK (net_amount_minor > 0),
    policy_version     TEXT NOT NULL,
    status             TEXT NOT NULL CHECK (status IN (
                           'REQUESTED', 'POLICY_REVIEW', 'PENDING_APPROVAL',
                           'APPROVED', 'SIGNED', 'BROADCASTED', 'CONFIRMED', 'FAILED', 'REJECTED'
                       )),
    approver_one       TEXT,
    approver_two       TEXT,
    anomaly_flags      JSONB NOT NULL DEFAULT '[]'::jsonb,
    hold_entry_id      UUID REFERENCES journal_entries(id),
    settle_entry_id    UUID REFERENCES journal_entries(id),
    tx_hash            TEXT,
    nonce_used         BIGINT,
    actual_gas_wei     NUMERIC(38,0),
    failure_reason     TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (gross_amount_minor = net_amount_minor + fee_amount_minor)
);
CREATE INDEX idx_withdraw_user_created ON withdrawal_requests(user_ref, created_at DESC);
CREATE INDEX idx_withdraw_status ON withdrawal_requests(status, created_at);

-- ---------------------------------------------------------------------------
-- 6. Immutable Append-Only Audit Logs
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    actor           TEXT NOT NULL,
    action          TEXT NOT NULL,
    entity_type     TEXT NOT NULL,
    entity_id       TEXT NOT NULL,
    tx_hash         TEXT,
    policy_version  TEXT,
    payload         JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only; % is forbidden', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER trg_journal_entries_immutable
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER trg_journal_lines_immutable
BEFORE UPDATE OR DELETE ON journal_lines
FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------------------
-- 7. Least-Privilege Database Roles (assign passwords via secret manager)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wallet_watcher_ro') THEN
        CREATE ROLE wallet_watcher_ro NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wallet_ledger_rw') THEN
        CREATE ROLE wallet_ledger_rw NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wallet_withdrawer_rw') THEN
        CREATE ROLE wallet_withdrawer_rw NOLOGIN;
    END IF;
END$$;

GRANT SELECT ON deposit_addresses, chain_checkpoints TO wallet_watcher_ro;
GRANT SELECT, INSERT, UPDATE ON onchain_deposits, chain_checkpoints TO wallet_watcher_ro;
GRANT INSERT ON audit_logs TO wallet_watcher_ro;

GRANT SELECT ON accounts, v_account_balances, deposit_addresses, idempotency_keys TO wallet_ledger_rw;
GRANT INSERT ON journal_entries, journal_lines, idempotency_keys, audit_logs TO wallet_ledger_rw;

GRANT SELECT ON v_account_balances, withdrawal_allowlist, wallet_nonces TO wallet_withdrawer_rw;
GRANT SELECT, INSERT, UPDATE ON withdrawal_requests, wallet_nonces, sweep_jobs TO wallet_withdrawer_rw;
GRANT INSERT ON journal_entries, journal_lines, idempotency_keys, audit_logs TO wallet_withdrawer_rw;
