package signer

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// UnsignedTxPayload carries only unsigned transaction parameters and policy proof
// to the isolated Signer microservice (KMS / HSM / air-gapped signing queue).
type UnsignedTxPayload struct {
	RequestID       string   `json:"request_id"`
	Purpose         string   `json:"purpose"` // WITHDRAW | SWEEP | GAS_FUNDING
	ChainID         int64    `json:"chain_id"`
	FromAddress     string   `json:"from_address"`
	ToAddress       string   `json:"to_address"`
	DerivationPath  string   `json:"derivation_path,omitempty"`
	Nonce           uint64   `json:"nonce"`
	GasLimit        uint64   `json:"gas_limit"`
	GasPriceWei     *big.Int `json:"gas_price_wei"`
	ValueWei        *big.Int `json:"value_wei"`
	DataHex         string   `json:"data_hex"`
	PolicyVersion   string   `json:"policy_version"`
	ApprovalTicket  string   `json:"approval_ticket"`
	IdempotencyKey  string   `json:"idempotency_key"`
}

type SignedTxResult struct {
	TxHash       string `json:"tx_hash"`
	RawTxHex     string `json:"raw_tx_hex"`
	SignerKeyID  string `json:"signer_key_id"`
	SignedAtUnix int64  `json:"signed_at_unix"`
}

// Signer abstracts an isolated KMS / HSM / air-gapped signing boundary.
// Implementations MUST validate ChainID, GasPrice cap, and ApprovalTicket independently.
type Signer interface {
	SignTransaction(ctx context.Context, req UnsignedTxPayload) (SignedTxResult, error)
}

// RemoteMTLSSigner calls an isolated signing service over mTLS + HMAC-SHA256 request signing.
type RemoteMTLSSigner struct {
	endpoint   *url.URL
	hmacSecret []byte
	client     *http.Client
}

func NewRemoteMTLSSigner(rawEndpoint string, hmacSecret []byte, tlsCfg *tls.Config) (*RemoteMTLSSigner, error) {
	u, err := url.Parse(rawEndpoint)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return nil, errors.New("signer: endpoint must be a valid https:// URL")
	}
	if len(hmacSecret) < 32 {
		return nil, errors.New("signer: HMAC secret must be at least 32 bytes")
	}
	if tlsCfg == nil || tlsCfg.MinVersion < tls.VersionTLS13 {
		return nil, errors.New("signer: TLS 1.3 mTLS configuration is required")
	}

	return &RemoteMTLSSigner{
		endpoint:   u,
		hmacSecret: hmacSecret,
		client: &http.Client{
			Timeout: 10 * time.Second,
			Transport: &http.Transport{
				TLSClientConfig: tlsCfg,
			},
			// Prevent SSRF redirects to unexpected internal hosts.
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}, nil
}

func (s *RemoteMTLSSigner) SignTransaction(ctx context.Context, req UnsignedTxPayload) (SignedTxResult, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return SignedTxResult{}, fmt.Errorf("signer: marshal payload: %w", err)
	}
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, s.hmacSecret)
	mac.Write([]byte(ts))
	mac.Write([]byte("."))
	mac.Write(body)
	sig := hex.EncodeToString(mac.Sum(nil))

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, s.endpoint.String()+"/v1/sign", bytes.NewReader(body))
	if err != nil {
		return SignedTxResult{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("X-Signer-Timestamp", ts)
	httpReq.Header.Set("X-Signer-Signature", sig)
	httpReq.Header.Set("Idempotency-Key", req.IdempotencyKey)

	resp, err := s.client.Do(httpReq)
	if err != nil {
		return SignedTxResult{}, fmt.Errorf("signer: remote call failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<16))
	if err != nil {
		return SignedTxResult{}, err
	}
	if resp.StatusCode != http.StatusOK {
		return SignedTxResult{}, fmt.Errorf("signer: rejected request (status %d)", resp.StatusCode)
	}

	var out SignedTxResult
	if err := json.Unmarshal(respBody, &out); err != nil {
		return SignedTxResult{}, fmt.Errorf("signer: invalid response: %w", err)
	}
	if out.TxHash == "" || out.RawTxHex == "" {
		return SignedTxResult{}, errors.New("signer: incomplete signed transaction response")
	}
	return out, nil
}
