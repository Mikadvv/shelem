package withdraw

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PolicyConfig struct {
	PolicyVersion          string
	PerUserDailyLimitMinor *big.Int // e.g., 1,000 USDT/day
	GlobalDailyLimitMinor  *big.Int // e.g., 25,000 USDT/day
	DualApprovalAboveMinor *big.Int // e.g., 500 USDT requires 2 distinct approvers
	RequireAllowlist       bool
	AllowlistCooldown      time.Duration // e.g., 24h after adding destination address
	NetworkFeeMinor        *big.Int      // Recovered at withdrawal (internal P2P stays 0 fee)
	PlatformFeeMinor       *big.Int
}

type RequestInput struct {
	IdempotencyKey string
	UserRef        string
	ToAddress      string
	GrossAmount    *big.Int
}

type PolicyDecision struct {
	Allowed              bool
	RequiresDualApproval bool
	AnomalyFlags         []string
	NetAmount            *big.Int
	TotalFee             *big.Int
}

type Service struct {
	pool   *pgxpool.Pool
	policy PolicyConfig
}

func NewService(pool *pgxpool.Pool, cfg PolicyConfig) *Service {
	return &Service{pool: pool, policy: cfg}
}

func (s *Service) EvaluatePolicy(ctx context.Context, req RequestInput) (PolicyDecision, error) {
	if !common.IsHexAddress(req.ToAddress) {
		return PolicyDecision{}, errors.New("withdraw: invalid EVM destination address")
	}
	if req.GrossAmount == nil || req.GrossAmount.Sign() <= 0 {
		return PolicyDecision{}, errors.New("withdraw: gross amount must be positive")
	}

	totalFee := new(big.Int).Add(
		zeroIfNil(s.policy.NetworkFeeMinor),
		zeroIfNil(s.policy.PlatformFeeMinor),
	)
	if req.GrossAmount.Cmp(totalFee) <= 0 {
		return PolicyDecision{}, errors.New("withdraw: amount must exceed withdrawal network/sweep fee")
	}
	netAmount := new(big.Int).Sub(req.GrossAmount, totalFee)

	flags := make([]string, 0)

	// 1. Check destination allowlist & cooldown window
	if s.policy.RequireAllowlist {
		var activeAfter time.Time
		err := s.pool.QueryRow(ctx,
			`SELECT active_after FROM withdrawal_allowlist WHERE user_ref = $1 AND lower(address) = lower($2)`,
			req.UserRef, req.ToAddress,
		).Scan(&activeAfter)
		if err != nil {
			return PolicyDecision{}, errors.New("withdraw: destination address is not in allowlist")
		}
		if time.Now().Before(activeAfter) {
			return PolicyDecision{}, fmt.Errorf("withdraw: destination address is still in cooldown until %s", activeAfter.Format(time.RFC3339))
		}
	}

	// 2. Per-user daily velocity limit
	userUsed, err := s.sumDailyWithdrawals(ctx, req.UserRef)
	if err != nil {
		return PolicyDecision{}, err
	}
	if new(big.Int).Add(userUsed, req.GrossAmount).Cmp(s.policy.PerUserDailyLimitMinor) > 0 {
		return PolicyDecision{}, errors.New("withdraw: per-user daily velocity limit exceeded")
	}

	// 3. Global daily velocity limit
	globalUsed, err := s.sumDailyWithdrawals(ctx, "")
	if err != nil {
		return PolicyDecision{}, err
	}
	if new(big.Int).Add(globalUsed, req.GrossAmount).Cmp(s.policy.GlobalDailyLimitMinor) > 0 {
		return PolicyDecision{}, errors.New("withdraw: global daily withdrawal cap exceeded")
	}

	requiresDual := s.policy.DualApprovalAboveMinor != nil &&
		req.GrossAmount.Cmp(s.policy.DualApprovalAboveMinor) >= 0
	if requiresDual {
		flags = append(flags, "DUAL_APPROVAL_REQUIRED")
	}

	return PolicyDecision{
		Allowed:              true,
		RequiresDualApproval: requiresDual,
		AnomalyFlags:         flags,
		NetAmount:            netAmount,
		TotalFee:             totalFee,
	}, nil
}

func (s *Service) sumDailyWithdrawals(ctx context.Context, userRef string) (*big.Int, error) {
	var totalText string
	var err error
	if userRef != "" {
		err = s.pool.QueryRow(ctx,
			`SELECT COALESCE(SUM(gross_amount_minor), 0)::TEXT
			 FROM withdrawal_requests
			 WHERE user_ref = $1
			   AND status NOT IN ('FAILED', 'REJECTED')
			   AND created_at >= now() - interval '24 hours'`,
			userRef,
		).Scan(&totalText)
	} else {
		err = s.pool.QueryRow(ctx,
			`SELECT COALESCE(SUM(gross_amount_minor), 0)::TEXT
			 FROM withdrawal_requests
			 WHERE status NOT IN ('FAILED', 'REJECTED')
			   AND created_at >= now() - interval '24 hours'`,
		).Scan(&totalText)
	}
	if err != nil {
		return nil, err
	}
	val, ok := new(big.Int).SetString(totalText, 10)
	if !ok {
		return nil, errors.New("withdraw: invalid sum from database")
	}
	return val, nil
}

func zeroIfNil(v *big.Int) *big.Int {
	if v == nil {
		return big.NewInt(0)
	}
	return v
}
