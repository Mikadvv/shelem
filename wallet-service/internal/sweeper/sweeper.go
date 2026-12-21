package sweeper

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/ethclient"
	"github.com/jackc/pgx/v5/pgxpool"

	"shelem.local/wallet-service/internal/signer"
)

const erc20TransferABI = `[{"name":"transfer","type":"function","inputs":[{"name":"to","type":"address"},{"name":"value","type":"uint256"}],"outputs":[{"name":"","type":"bool"}]}]`

type Policy struct {
	ChainID             int64
	USDTContract        common.Address
	HotWalletAddress    common.Address
	MinUSDTThreshold    *big.Int // e.g., 10 * 10^18 (avoid sweeping dust!)
	GasPriceCapWei      *big.Int // e.g., 5 gwei cap on BSC
	MaxConcurrentSweeps int
	SweepGasLimit       uint64   // ~65,000 for BEP-20 transfer
	GasFundingBufferWei *big.Int // e.g., 1.25x estimated gas cost
	PolicyVersion       string
}

type Sweeper struct {
	pool   *pgxpool.Pool
	rpc    *ethclient.Client
	signer signer.Signer
	policy Policy
	abi    abi.ABI
}

func NewSweeper(pool *pgxpool.Pool, rpc *ethclient.Client, s signer.Signer, p Policy) (*Sweeper, error) {
	parsed, err := abi.JSON(strings.NewReader(erc20TransferABI))
	if err != nil {
		return nil, err
	}
	if p.GasPriceCapWei == nil || p.GasPriceCapWei.Sign() <= 0 {
		return nil, errors.New("sweeper: gas_price_cap_wei must be positive")
	}
	if p.MinUSDTThreshold == nil || p.MinUSDTThreshold.Sign() <= 0 {
		return nil, errors.New("sweeper: min_usdt_threshold must be positive")
	}
	return &Sweeper{pool: pool, rpc: rpc, signer: s, policy: p, abi: parsed}, nil
}

// AllocateHotWalletNonce atomically reserves the next nonce for the Hot Wallet using
// row-level locking in PostgreSQL so concurrent gas-funding / withdrawal workers never collide.
func (sw *Sweeper) AllocateHotWalletNonce(ctx context.Context) (uint64, error) {
	tx, err := sw.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	var nextNonce int64
	err = tx.QueryRow(ctx,
		`SELECT next_nonce FROM wallet_nonces WHERE chain_id = $1 AND address = $2 FOR UPDATE`,
		sw.policy.ChainID, strings.ToLower(sw.policy.HotWalletAddress.Hex()),
	).Scan(&nextNonce)
	if err != nil {
		return 0, fmt.Errorf("sweeper: read hot wallet nonce: %w", err)
	}
	if _, err := tx.Exec(ctx,
		`UPDATE wallet_nonces SET next_nonce = next_nonce + 1, updated_at = now() WHERE chain_id = $1 AND address = $2`,
		sw.policy.ChainID, strings.ToLower(sw.policy.HotWalletAddress.Hex()),
	); err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return uint64(nextNonce), nil
}

// BuildUnsignedSweepTx validates gas cap, checks deposit address BNB balance, and either
// returns a gas_funding unsigned tx (needsFunding=true) or the BEP-20 USDT sweep tx.
func (sw *Sweeper) BuildUnsignedSweepTx(
	ctx context.Context,
	jobID string,
	depositAddr common.Address,
	derivationPath string,
	usdtAmount *big.Int,
	depositNonce uint64,
) (payload signer.UnsignedTxPayload, needsGasFunding bool, err error) {
	if usdtAmount.Cmp(sw.policy.MinUSDTThreshold) < 0 {
		return signer.UnsignedTxPayload{}, false, errors.New("sweeper: amount below min_usdt_threshold")
	}

	gasPrice, err := sw.rpc.SuggestGasPrice(ctx)
	if err != nil {
		return signer.UnsignedTxPayload{}, false, err
	}
	if gasPrice.Cmp(sw.policy.GasPriceCapWei) > 0 {
		return signer.UnsignedTxPayload{}, false, fmt.Errorf("sweeper: gas price %s exceeds cap %s", gasPrice, sw.policy.GasPriceCapWei)
	}

	estimatedGasCost := new(big.Int).Mul(gasPrice, new(big.Int).SetUint64(sw.policy.SweepGasLimit))
	bnbBal, err := sw.rpc.BalanceAt(ctx, depositAddr, nil)
	if err != nil {
		return signer.UnsignedTxPayload{}, false, err
	}

	if bnbBal.Cmp(estimatedGasCost) < 0 {
		deficit := new(big.Int).Sub(estimatedGasCost, bnbBal)
		if sw.policy.GasFundingBufferWei != nil {
			deficit.Add(deficit, sw.policy.GasFundingBufferWei)
		}
		hotNonce, err := sw.AllocateHotWalletNonce(ctx)
		if err != nil {
			return signer.UnsignedTxPayload{}, true, err
		}
		return signer.UnsignedTxPayload{
			RequestID:      jobID + ":gas",
			Purpose:        "GAS_FUNDING",
			ChainID:        sw.policy.ChainID,
			FromAddress:    sw.policy.HotWalletAddress.Hex(),
			ToAddress:      depositAddr.Hex(),
			Nonce:          hotNonce,
			GasLimit:       21000,
			GasPriceWei:    gasPrice,
			ValueWei:       deficit,
			PolicyVersion:  sw.policy.PolicyVersion,
			IdempotencyKey: "gas:" + jobID,
		}, true, nil
	}

	data, err := sw.abi.Pack("transfer", sw.policy.HotWalletAddress, usdtAmount)
	if err != nil {
		return signer.UnsignedTxPayload{}, false, err
	}
	return signer.UnsignedTxPayload{
		RequestID:      jobID,
		Purpose:        "SWEEP",
		ChainID:        sw.policy.ChainID,
		FromAddress:    depositAddr.Hex(),
		ToAddress:      sw.policy.USDTContract.Hex(),
		DerivationPath: derivationPath,
		Nonce:          depositNonce,
		GasLimit:       sw.policy.SweepGasLimit,
		GasPriceWei:    gasPrice,
		ValueWei:       big.NewInt(0),
		DataHex:        "0x" + hex.EncodeToString(data),
		PolicyVersion:  sw.policy.PolicyVersion,
		IdempotencyKey: "sweep:" + jobID,
	}, false, nil
}
