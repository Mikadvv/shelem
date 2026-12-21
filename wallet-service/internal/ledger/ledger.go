package ledger

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const AssetUSDT = "USDT_BEP20"
const AssetBNB = "BNB"

var (
	ErrInvalidAmount      = errors.New("ledger: amount must be strictly positive")
	ErrInsufficientFunds  = errors.New("ledger: insufficient available balance")
	ErrSameAccount        = errors.New("ledger: source and destination accounts must differ")
	ErrIdempotencyConflict = errors.New("ledger: idempotency key already used with different payload")
)

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

type Line struct {
	AccountID string
	Asset     string
	Direction string // DEBIT | CREDIT
	Amount    *big.Int
}

func hashRequest(parts ...string) string {
	h := sha256.New()
	for _, p := range parts {
		h.Write([]byte(p))
		h.Write([]byte("|"))
	}
	return hex.EncodeToString(h.Sum(nil))
}

func (s *Service) checkIdempotency(ctx context.Context, tx pgx.Tx, key, scope, reqHash string) (existingEntryID string, found bool, err error) {
	var storedHash string
	var entryID *string
	err = tx.QueryRow(ctx,
		`SELECT request_hash, journal_entry_id FROM idempotency_keys WHERE idempotency_key = $1 FOR UPDATE`,
		key,
	).Scan(&storedHash, &entryID)
	if errors.Is(err, pgx.ErrNoRows) {
		_, err = tx.Exec(ctx,
			`INSERT INTO idempotency_keys (idempotency_key, scope, request_hash) VALUES ($1, $2, $3)`,
			key, scope, reqHash,
		)
		return "", false, err
	}
	if err != nil {
		return "", false, err
	}
	if storedHash != reqHash {
		return "", false, ErrIdempotencyConflict
	}
	if entryID != nil {
		return *entryID, true, nil
	}
	return "", false, nil
}

func (s *Service) postBalancedEntry(
	ctx context.Context,
	tx pgx.Tx,
	entryType, refID, idempotencyKey string,
	metadataJSON string,
	lines []Line,
) (string, error) {
	// Verify balance invariants in-memory before hitting the deferred DB trigger.
	totals := map[string]*big.Int{}
	for _, ln := range lines {
		if ln.Amount == nil || ln.Amount.Sign() <= 0 {
			return "", ErrInvalidAmount
		}
		if totals[ln.Asset] == nil {
			totals[ln.Asset] = new(big.Int)
		}
		if ln.Direction == "CREDIT" {
			totals[ln.Asset].Add(totals[ln.Asset], ln.Amount)
		} else {
			totals[ln.Asset].Sub(totals[ln.Asset], ln.Amount)
		}
	}
	for asset, delta := range totals {
		if delta.Sign() != 0 {
			return "", fmt.Errorf("ledger: unbalanced entry for asset %s", asset)
		}
	}

	var entryID string
	err := tx.QueryRow(ctx,
		`INSERT INTO journal_entries (entry_type, reference_id, idempotency_key, metadata)
		 VALUES ($1, $2, $3, $4::jsonb)
		 RETURNING id`,
		entryType, refID, idempotencyKey, metadataJSON,
	).Scan(&entryID)
	if err != nil {
		return "", err
	}

	for _, ln := range lines {
		_, err = tx.Exec(ctx,
			`INSERT INTO journal_lines (entry_id, account_id, asset, direction, amount_minor)
			 VALUES ($1, $2, $3, $4, $5::numeric)`,
			entryID, ln.AccountID, ln.Asset, ln.Direction, ln.Amount.String(),
		)
		if err != nil {
			return "", err
		}
	}

	if idempotencyKey != "" {
		_, err = tx.Exec(ctx,
			`UPDATE idempotency_keys SET journal_entry_id = $1 WHERE idempotency_key = $2`,
			entryID, idempotencyKey,
		)
		if err != nil {
			return "", err
		}
	}
	return entryID, nil
}

func (s *Service) lockAndGetBalance(ctx context.Context, tx pgx.Tx, accountID, asset string) (*big.Int, error) {
	// Lock account row to serialize concurrent debits under PostgreSQL.
	var dummy string
	if err := tx.QueryRow(ctx, `SELECT id FROM accounts WHERE id = $1 FOR UPDATE`, accountID).Scan(&dummy); err != nil {
		return nil, err
	}
	var balText string
	err := tx.QueryRow(ctx,
		`SELECT COALESCE(SUM(
			CASE WHEN direction = 'CREDIT' THEN amount_minor
			     WHEN direction = 'DEBIT'  THEN -amount_minor
			     ELSE 0 END
		), 0)::TEXT
		FROM journal_lines WHERE account_id = $1 AND asset = $2`,
		accountID, asset,
	).Scan(&balText)
	if err != nil {
		return nil, err
	}
	bal, ok := new(big.Int).SetString(balText, 10)
	if !ok {
		return nil, fmt.Errorf("ledger: invalid balance text %q", balText)
	}
	return bal, nil
}

// TransferInternal performs an atomic, zero-fee P2P transfer strictly inside PostgreSQL.
func (s *Service) TransferInternal(
	ctx context.Context,
	idempotencyKey, fromAccountID, toAccountID, asset string,
	amount *big.Int,
) (string, error) {
	if fromAccountID == toAccountID {
		return "", ErrSameAccount
	}
	if amount == nil || amount.Sign() <= 0 {
		return "", ErrInvalidAmount
	}

	reqHash := hashRequest("transfer_internal", fromAccountID, toAccountID, asset, amount.String())
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	if existingID, found, err := s.checkIdempotency(ctx, tx, idempotencyKey, "transfer_internal", reqHash); err != nil {
		return "", err
	} else if found {
		return existingID, nil
	}

	// Lock both accounts in deterministic lexicographical order to avoid deadlocks.
	first, second := fromAccountID, toAccountID
	if first > second {
		first, second = second, first
	}
	if _, err := s.lockAndGetBalance(ctx, tx, first, asset); err != nil {
		return "", err
	}
	if _, err := s.lockAndGetBalance(ctx, tx, second, asset); err != nil {
		return "", err
	}

	bal, err := s.lockAndGetBalance(ctx, tx, fromAccountID, asset)
	if err != nil {
		return "", err
	}
	if bal.Cmp(amount) < 0 {
		return "", ErrInsufficientFunds
	}

	entryID, err := s.postBalancedEntry(ctx, tx, "TRANSFER_INTERNAL", fromAccountID, idempotencyKey, `{"fee":"0"}`, []Line{
		{AccountID: fromAccountID, Asset: asset, Direction: "DEBIT", Amount: amount},
		{AccountID: toAccountID, Asset: asset, Direction: "CREDIT", Amount: amount},
	})
	if err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return entryID, nil
}

// ReserveWithdrawal moves gross funds from USER_AVAILABLE -> USER_LOCKED atomically.
func (s *Service) ReserveWithdrawal(
	ctx context.Context,
	idempotencyKey, requestID, availAccountID, lockedAccountID string,
	grossAmount *big.Int,
) (string, error) {
	reqHash := hashRequest("withdraw_hold", requestID, availAccountID, lockedAccountID, grossAmount.String())
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	if existingID, found, err := s.checkIdempotency(ctx, tx, idempotencyKey, "withdraw_hold", reqHash); err != nil {
		return "", err
	} else if found {
		return existingID, nil
	}

	bal, err := s.lockAndGetBalance(ctx, tx, availAccountID, AssetUSDT)
	if err != nil {
		return "", err
	}
	if bal.Cmp(grossAmount) < 0 {
		return "", ErrInsufficientFunds
	}

	entryID, err := s.postBalancedEntry(ctx, tx, "WITHDRAW_HOLD", requestID, idempotencyKey, `{}`, []Line{
		{AccountID: availAccountID, Asset: AssetUSDT, Direction: "DEBIT", Amount: grossAmount},
		{AccountID: lockedAccountID, Asset: AssetUSDT, Direction: "CREDIT", Amount: grossAmount},
	})
	if err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return entryID, nil
}

// SettleWithdrawal debits USER_LOCKED -> hot_wallet clearing + fee revenue after on-chain confirmation.
func (s *Service) SettleWithdrawal(
	ctx context.Context,
	idempotencyKey, requestID, lockedAccountID, hotWalletClearingID, feeRevenueID, txHash string,
	grossAmount, netAmount, feeAmount *big.Int,
) (string, error) {
	if new(big.Int).Add(netAmount, feeAmount).Cmp(grossAmount) != 0 {
		return "", errors.New("ledger: net + fee must equal gross amount")
	}
	reqHash := hashRequest("withdraw_settle", requestID, txHash, grossAmount.String())
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	if existingID, found, err := s.checkIdempotency(ctx, tx, idempotencyKey, "withdraw_settle", reqHash); err != nil {
		return "", err
	} else if found {
		return existingID, nil
	}

	lines := []Line{
		{AccountID: lockedAccountID, Asset: AssetUSDT, Direction: "DEBIT", Amount: grossAmount},
		{AccountID: hotWalletClearingID, Asset: AssetUSDT, Direction: "CREDIT", Amount: netAmount},
	}
	if feeAmount.Sign() > 0 {
		lines = append(lines, Line{AccountID: feeRevenueID, Asset: AssetUSDT, Direction: "CREDIT", Amount: feeAmount})
	}
	meta := fmt.Sprintf(`{"tx_hash":%q}`, txHash)
	entryID, err := s.postBalancedEntry(ctx, tx, "WITHDRAW_SETTLE", requestID, idempotencyKey, meta, lines)
	if err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return entryID, nil
}
