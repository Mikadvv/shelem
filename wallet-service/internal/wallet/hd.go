package wallet

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"

	"github.com/btcsuite/btcd/btcutil/hdkeychain"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

var (
	ErrPrivateKeyRejected = errors.New("wallet: extended private keys (xprv) are strictly forbidden in API/worker layers")
	ErrInvalidIndex       = errors.New("wallet: derivation index must be non-negative and below hardened range")
)

// XpubDeriver derives unique BEP-20/EVM deposit addresses strictly from an extended
// public key (xpub at account level m/44'/60'/0'). No private key material ever enters
// this package or process memory.
type XpubDeriver struct {
	accountPubKey *hdkeychain.ExtendedKey // neutered key at m/44'/60'/0'
	externalChain *hdkeychain.ExtendedKey // derived non-hardened branch /0
	fingerprint   string
	keyVersion    int
}

func NewXpubDeriver(xpub string, keyVersion int) (*XpubDeriver, error) {
	trimmed := strings.TrimSpace(xpub)
	if trimmed == "" {
		return nil, errors.New("wallet: xpub is required")
	}
	if strings.HasPrefix(trimmed, "xprv") || strings.HasPrefix(trimmed, "yprv") || strings.HasPrefix(trimmed, "zprv") {
		return nil, ErrPrivateKeyRejected
	}

	extKey, err := hdkeychain.NewKeyFromString(trimmed)
	if err != nil {
		return nil, fmt.Errorf("wallet: invalid xpub: %w", err)
	}
	if extKey.IsPrivate() {
		return nil, ErrPrivateKeyRejected
	}

	// Non-hardened external receiving chain: /0
	external, err := extKey.Derive(0)
	if err != nil {
		return nil, fmt.Errorf("wallet: derive external chain: %w", err)
	}

	sum := sha256.Sum256([]byte(trimmed))
	return &XpubDeriver{
		accountPubKey: extKey,
		externalChain: external,
		fingerprint:   hex.EncodeToString(sum[:]),
		keyVersion:    keyVersion,
	}, nil
}

func (d *XpubDeriver) KeyVersion() int     { return d.keyVersion }
func (d *XpubDeriver) Fingerprint() string { return d.fingerprint }

type DerivedAddress struct {
	Address        common.Address
	DerivationPath string
	Index          uint32
	KeyVersion     int
}

// DeriveDepositAddress deterministically derives m/44'/60'/0'/0/{index}.
func (d *XpubDeriver) DeriveDepositAddress(index uint32) (DerivedAddress, error) {
	if index >= hdkeychain.HardenedKeyStart {
		return DerivedAddress{}, ErrInvalidIndex
	}
	child, err := d.externalChain.Derive(index)
	if err != nil {
		return DerivedAddress{}, fmt.Errorf("wallet: derive index %d: %w", index, err)
	}
	ecPub, err := child.ECPubKey()
	if err != nil {
		return DerivedAddress{}, fmt.Errorf("wallet: ec pubkey %d: %w", index, err)
	}
	addr := crypto.PubkeyToAddress(*ecPub.ToECDSA())
	return DerivedAddress{
		Address:        addr,
		DerivationPath: fmt.Sprintf("m/44'/60'/0'/0/%d", index),
		Index:          index,
		KeyVersion:     d.keyVersion,
	}, nil
}
