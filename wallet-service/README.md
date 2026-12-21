# Custodial USDT (BEP-20) Wallet & Double-Entry Ledger Service (Go + PostgreSQL)

Standalone production architecture module ready to run alongside the Shelem Live game server.
Designed for **zero-fee internal P2P transfers** with gas/sweep costs recovered only at external withdrawal.

## Folder Structure

```text
wallet-service/
├── go.mod
├── migrations/
│   └── 001_wallet_ledger.sql     # Double-entry schema, deferred balance trigger, immutable audit logs, least-privilege roles
├── internal/
│   ├── ledger/ledger.go          # SERIALIZABLE double-entry postings, big.Int base units, idempotency keys
│   ├── wallet/hd.go              # xpub-only BIP-32/44 derivation (m/44'/60'/0'/0/{index}), rejects xprv
│   ├── signer/signer.go          # Isolated Signer interface (mTLS 1.3 + HMAC-SHA256 client to KMS/HSM)
│   ├── watcher/watcher.go        # Redundant multi-RPC quorum watcher for BEP-20 Transfer logs + reorg handling
│   ├── sweeper/sweeper.go        # Threshold/gas-cap sweeper, gas-funding queue, DB-locked Hot Wallet nonce manager
│   └── withdraw/service.go       # Allowlist cooldowns, per-user/global daily velocity caps, dual-approval policy
└── README.md
```

## Architectural Enhancements Over the Baseline Design

1. **Integer Base Units Only (`NUMERIC(38,0)`)**: BEP-20 USDT uses **18 decimals** (`1 USDT = 10^18` minor units). Storing `NUMERIC(38,0)` guarantees zero floating-point rounding drift across internal transfers, holds, and on-chain reconciliation.
2. **Deferred Database Balance Trigger**: Even if a bug slips into application code, PostgreSQL rejects any commit where `SUM(debit) != SUM(credit)` per `(entry_id, asset)`.
3. **True Multi-RPC Quorum**: `VerifyRPCQuorum` compares chain ID and block hashes across at least 2 independent BSC RPC endpoints before trusting logs.
4. **Hardened Hot Wallet Nonce Serialization**: `wallet_nonces` row locking prevents stuck/colliding nonces across concurrent gas-funding and withdrawal workers.
5. **Cold-Tier Operational Tip**: Consider adding a **Warm Wallet** tier (e.g., max 5% of total USDT TVL in Hot Wallet, automatic top-up alerts, and Gnosis Safe multisig for Cold Treasury).
6. **Gas Cost Optimization**: Instead of funding BNB immediately on every $1 deposit, set `min_usdt_threshold` (e.g. `25 USDT`) so sweeping only runs when gas cost is a tiny fraction of the swept balance.

## Local BSC Fork / Testnet Testing

1. Start PostgreSQL 16 and apply `migrations/001_wallet_ledger.sql`.
2. Spin up a local BSC fork with Foundry Anvil:
   ```bash
   anvil --fork-url https://bsc-dataseed.binance.org --chain-id 56
   ```
   Or target **BSC Testnet (`chain_id: 97`)** with faucet tBNB and test BEP-20 USDT.
3. Run unit & integration tests verifying:
   - Concurrent `TransferInternal` race conditions never drive balance negative.
   - Idempotency key replay returns the original `journal_entry_id` without double-posting.
   - Rejecting any `xprv` passed to `NewXpubDeriver`.
   - Withdrawal velocity limit, allowlist 24h cooldown, and dual-approval gate.
   - Reorg reversal creates an offsetting `DEPOSIT_REORG_REVERSAL` entry without mutating history.

## Key Rotation & KMS/HSM Hardening

- Generate master seeds **offline** on an air-gapped machine / HSM (never on CI or API servers).
- Import only the **account-level `xpub`** (`m/44'/60'/0'`) into `hd_key_versions` with a new `key_version`.
- To rotate keys: insert `key_version = N+1`, flip `active = true` for new deposits, keep the old `xpub` read-only so existing deposit addresses continue to watch and sweep cleanly.
- Require **mTLS 1.3 + short-lived HMAC-SHA256 timestamped headers** between workers and the isolated Signer service, with firewall egress rules allowing only approved RPCs and the Signer internal IP.
