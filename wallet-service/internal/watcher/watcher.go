package watcher

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
)

// Standard ERC-20 / BEP-20 Transfer(address,address,uint256) event topic0.
var transferEventTopic = crypto.Keccak256Hash([]byte("Transfer(address,address,uint256)"))

// BSC Mainnet official BEP-20 USDT contract (18 decimals).
const DefaultBSCUSDTContract = "0x55d398326f99059fF775485246999027B3197955"

type Config struct {
	ChainID               int64 // 56 mainnet, 97 testnet
	USDTContract          common.Address
	RequiredConfirmations uint64 // e.g., 15 blocks on BSC (~45s)
	QuorumRPCs            []*ethclient.Client
	ExpectedDecimals      uint8 // 18 on BSC BEP-20 USDT
}

type ObservedDeposit struct {
	ChainID       int64
	TxHash        common.Hash
	LogIndex      uint
	BlockNumber   uint64
	BlockHash     common.Hash
	ToAddress     common.Address
	AmountMinor   *big.Int
	Confirmations uint64
}

// VerifyRPCQuorum checks that at least two independent RPC nodes agree on chain ID
// and block hash before trusting any deposit log (defends against compromised/stale nodes).
func VerifyRPCQuorum(ctx context.Context, cfg Config, blockNum uint64) (common.Hash, error) {
	if len(cfg.QuorumRPCs) < 2 {
		return common.Hash{}, errors.New("watcher: at least 2 independent RPC clients are required for quorum verification")
	}
	expectedChain := big.NewInt(cfg.ChainID)
	counts := map[common.Hash]int{}
	var quorumHash common.Hash

	for _, client := range cfg.QuorumRPCs {
		cid, err := client.ChainID(ctx)
		if err != nil || cid.Cmp(expectedChain) != 0 {
			continue
		}
		header, err := client.HeaderByNumber(ctx, new(big.Int).SetUint64(blockNum))
		if err != nil {
			continue
		}
		h := header.Hash()
		counts[h]++
		if counts[h] >= (len(cfg.QuorumRPCs)/2)+1 {
			quorumHash = h
			break
		}
	}
	if quorumHash == (common.Hash{}) {
		return common.Hash{}, fmt.Errorf("watcher: RPC quorum disagreement or failure at block %d", blockNum)
	}
	return quorumHash, nil
}

// ScanRange fetches BEP-20 Transfer logs from [fromBlock, toBlock], filters to known
// deposit addresses, and computes confirmations against the quorum-verified chain head.
func ScanRange(
	ctx context.Context,
	cfg Config,
	fromBlock, toBlock, headBlock uint64,
	knownAddresses map[string]struct{},
) ([]ObservedDeposit, error) {
	if toBlock < fromBlock {
		return nil, nil
	}
	if _, err := VerifyRPCQuorum(ctx, cfg, toBlock); err != nil {
		return nil, err
	}

	query := ethereum.FilterQuery{
		FromBlock: new(big.Int).SetUint64(fromBlock),
		ToBlock:   new(big.Int).SetUint64(toBlock),
		Addresses: []common.Address{cfg.USDTContract},
		Topics:    [][]common.Hash{{transferEventTopic}},
	}
	logs, err := cfg.QuorumRPCs[0].FilterLogs(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("watcher: filter logs: %w", err)
	}

	deposits := make([]ObservedDeposit, 0)
	for _, lg := range logs {
		if lg.Removed {
			continue // Reorg-removed log; handle via DetectReorgs on persisted PENDING/CONFIRMED rows.
		}
		dep, ok := decodeTransferLog(lg, cfg.ChainID, headBlock, knownAddresses)
		if ok {
			deposits = append(deposits, dep)
		}
	}
	return deposits, nil
}

func decodeTransferLog(
	lg types.Log,
	chainID int64,
	headBlock uint64,
	knownAddresses map[string]struct{},
) (ObservedDeposit, bool) {
	if len(lg.Topics) < 3 || len(lg.Data) != 32 {
		return ObservedDeposit{}, false
	}
	toAddr := common.BytesToAddress(lg.Topics[2].Bytes())
	if _, watched := knownAddresses[strings.ToLower(toAddr.Hex())]; !watched {
		return ObservedDeposit{}, false
	}
	amount := new(big.Int).SetBytes(lg.Data)
	if amount.Sign() <= 0 {
		return ObservedDeposit{}, false
	}
	var conf uint64
	if headBlock >= lg.BlockNumber {
		conf = headBlock - lg.BlockNumber + 1
	}
	return ObservedDeposit{
		ChainID:       chainID,
		TxHash:        lg.TxHash,
		LogIndex:      lg.Index,
		BlockNumber:   lg.BlockNumber,
		BlockHash:     lg.BlockHash,
		ToAddress:     toAddr,
		AmountMinor:   amount,
		Confirmations: conf,
	}, true
}
