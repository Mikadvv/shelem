package main

// The home screen's API: one endpoint that returns everything the lobby draws,
// and one per action. It is deliberately boring — the interesting rules live in
// internal/wallet, and every number below comes out of the ledger rather than
// out of a field somebody updated.
//
// This is the harness's stand-in for milestone M5. The flows, the limits, the
// escrow and the ledger are real; the money is simulated and nothing touches a
// chain.

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"shelem/backend/internal/economy"
	"shelem/backend/internal/wallet"
)

// guestID is the account the harness starts with, before anybody has signed in:
// one browser, one ledger account, and a sign-in that claims it (see identity.go).
const guestID = "player"

// walletAPI owns the economy the home screen talks to.
type walletAPI struct {
	svc     *wallet.Service
	session *session
	// resolve turns a transfer's recipient from an @handle into an account id.
	// It is the identity service's index, injected rather than duplicated, so a
	// handle means the same thing everywhere it is typed.
	resolve func(string) (string, error)
}

// me is the account every route acts on: whoever is signed in, or the guest
// account before that.
func (a *walletAPI) me() string { return a.session.Current() }

// newWalletAPI serves the lobby on a service somebody else created, so the rooms
// and the lobby are provably talking about the same ledger.
func newWalletAPI(svc *wallet.Service, sess *session, resolve func(string) (string, error)) *walletAPI {
	if resolve == nil {
		resolve = func(token string) (string, error) { return token, nil }
	}
	return &walletAPI{svc: svc, session: sess, resolve: resolve}
}

// newWalletService is the harness's opening position.
func newWalletService() *wallet.Service {
	api := &walletAPI{svc: wallet.New(wallet.DefaultConfig())}
	ctx := context.Background()
	// A market maker, so the book a player sees is tradeable from the first
	// screen — a book with no bid is a dead book.
	_ = api.svc.SeedHouse(ctx, dec("5000"), economy.FromInt(500000))
	// The harness's opening position: a simulated TRC-20 deposit and the joining
	// gift, both posted through the same flows a player would use.
	if _, err := api.svc.DepositUSDT(ctx, guestID, "25", "seed-deposit-1"); err == nil {
		_, _ = api.svc.Welcome(ctx, guestID)
		// Five packs, so the lobby's own tables are affordable on first load: a
		// harness that cannot sit down at its own table teaches nothing.
		_, _ = api.svc.BuyCoins(ctx, guestID, 5)
	}
	return api.svc
}

func dec(text string) economy.Decimal { return economy.MustDecimal(text) }

// ---------------------------------------------------------------- reading ---

type walletView struct {
	Coins        string        `json:"coins"`
	USDT         string        `json:"usdt"`
	LockedCoins  string        `json:"lockedCoins"`
	LockedUSDT   string        `json:"lockedUsdt"`
	Code         string        `json:"code"`
	Premium      premiumView   `json:"premium"`
	Bids         []orderView   `json:"bids"`
	Asks         []orderView   `json:"asks"`
	LastPrice    string        `json:"lastPrice"`
	Orders       []orderView   `json:"orders"`
	Statement    []lineView    `json:"statement"`
	OwedUSDT     string        `json:"owedUsdt"`
	FeeUSDT      string        `json:"feeUsdt"`
	PackUSDT     string        `json:"packUsdt"`
	CoinsPerPack int           `json:"coinsPerPack"`
	LotSize      int           `json:"lotSize"`
	WithdrawMin  string        `json:"withdrawMin"`
	WithdrawFee  string        `json:"withdrawFee"`
	AdsPerDay    int           `json:"adsPerDay"`
	Error        string        `json:"error,omitempty"`
	Notice       string        `json:"notice,omitempty"`
	Movement     *movementView `json:"movement,omitempty"`
}

type movementView struct {
	Kind string `json:"kind"`
	Text string `json:"text"`
}

type premiumView struct {
	AdsLeft        int         `json:"adsLeft"`
	AdsPerDay      int         `json:"adsPerDay"`
	WheelReady     bool        `json:"wheelReady"`
	Referred       int         `json:"referred"`
	AdReward       string      `json:"adReward"`
	ReferralReward string      `json:"referralReward"`
	WelcomeCoins   string      `json:"welcomeCoins"`
	Prizes         []prizeView `json:"prizes"`
}

type prizeView struct {
	Label string `json:"label"`
	Coins string `json:"coins"`
}

type orderView struct {
	ID        string `json:"id"`
	Side      string `json:"side"`
	Coins     string `json:"coins"`
	Remaining string `json:"remaining"`
	Price     string `json:"price"`
	Status    string `json:"status"`
	House     bool   `json:"house"`
}

type lineView struct {
	Asset     string `json:"asset"`
	Direction string `json:"direction"`
	Amount    string `json:"amount"`
	Kind      string `json:"kind"`
	Memo      string `json:"memo"`
	After     string `json:"after"`
	At        string `json:"at"`
}

// state is the whole lobby payload. Every action answers with it, so the screen
// never has to guess what changed.
func (a *walletAPI) state(ctx context.Context, movement *movementView, notice string) walletView {
	cfg := wallet.DefaultConfig()
	view := walletView{
		PackUSDT:     cfg.PackUSDT.String(),
		CoinsPerPack: wallet.CoinsPerPack,
		LotSize:      wallet.LotSize,
		WithdrawMin:  cfg.WithdrawMin.String(),
		WithdrawFee:  cfg.WithdrawFee.String(),
		AdsPerDay:    cfg.AdsPerDay,
		Movement:     movement,
		Notice:       notice,
		Code:         a.svc.Code(a.me()),
	}
	balances, err := a.svc.Balances(ctx, a.me())
	if err != nil {
		view.Error = err.Error()
		return view
	}
	view.Coins, view.USDT = balances.Coins.String(), balances.USDT.String()
	view.LockedCoins, view.LockedUSDT = balances.LockedCoins.String(), balances.LockedUSDT.String()

	if premium, err := a.svc.Premium(ctx, a.me()); err == nil {
		view.Premium = premiumView{
			AdsLeft: premium.AdsLeft, AdsPerDay: premium.AdsPerDay,
			WheelReady: premium.WheelReady, Referred: premium.Referred,
			AdReward:       premium.AdReward.String(),
			ReferralReward: premium.ReferralReward.String(),
			WelcomeCoins:   premium.WelcomeCoins.String(),
		}
		for _, prize := range premium.WheelPrizes {
			view.Premium.Prizes = append(view.Premium.Prizes, prizeView{Label: prize.Label, Coins: prize.Coins.String()})
		}
	}

	bids, asks, last := a.svc.Book(ctx)
	for _, order := range bids {
		view.Bids = append(view.Bids, orderViewOf(order))
	}
	for _, order := range asks {
		view.Asks = append(view.Asks, orderViewOf(order))
	}
	view.LastPrice = last.String()
	for _, order := range a.svc.Orders(ctx, a.me()) {
		view.Orders = append(view.Orders, orderViewOf(order))
	}

	if lines, err := a.svc.Statement(ctx, a.me(), 20); err == nil {
		for _, line := range lines {
			view.Statement = append(view.Statement, lineView{
				Asset: line.Asset, Direction: line.Direction, Amount: line.Amount.String(),
				Kind: line.Kind, Memo: line.Memo, After: line.BalanceAfter.String(),
				At: line.CreatedAt.Format("15:04"),
			})
		}
	}
	if owed, err := a.svc.Owed(ctx, wallet.AssetUSDT); err == nil {
		view.OwedUSDT = owed.String()
	}
	if revenue, err := a.svc.Revenue(ctx, wallet.AssetUSDT); err == nil {
		view.FeeUSDT = revenue.String()
	}
	return view
}

func orderViewOf(order wallet.Order) orderView {
	return orderView{
		ID: order.ID, Side: order.Side, Coins: order.Coins.String(),
		Remaining: order.Remaining.String(), Price: order.PricePerPack.String(),
		Status: order.Status, House: order.House,
	}
}

// ----------------------------------------------------------------- routing ---

// register mounts the home screen's endpoints on the harness's mux.
func (a *walletAPI) register(mux *http.ServeMux) {
	mux.HandleFunc("/api/wallet", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, a.state(r.Context(), nil, ""))
	})
	mux.HandleFunc("/api/wallet/deposit", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		txID := req.TxID
		if txID == "" {
			txID = fmt.Sprintf("sim-%d", time.Now().UnixNano())
		}
		receipt, err := a.svc.DepositUSDT(ctx, a.me(), req.Amount, txID)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "deposit", Text: receipt.Amount.String() + " تتر"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/buy", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		receipt, err := a.svc.BuyCoins(ctx, a.me(), req.Packs)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "buy", Text: receipt.Amount.String() + " سکه"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/withdraw", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		receipt, err := a.svc.WithdrawUSDT(ctx, a.me(), req.Amount, req.Address)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "withdraw", Text: receipt.Amount.String() + " تتر برای بررسی"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/transfer", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		to, err := a.resolve(req.To)
		if err != nil {
			return walletView{}, err
		}
		receipt, err := a.svc.Transfer(ctx, a.me(), to, req.Asset, req.Amount, req.Memo)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "transfer", Text: receipt.Amount.String() + " به " + req.To}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/order", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		order, err := a.svc.PlaceOrder(ctx, a.me(), req.Side, req.Coins, req.Price)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "order", Text: order.Side + " " + order.Coins.String()}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/cancel", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		if _, err := a.svc.CancelOrder(ctx, a.me(), req.ID); err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "cancel", Text: "لغو شد"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/ad", a.post(func(ctx context.Context, _ walletRequest) (walletView, error) {
		receipt, err := a.svc.WatchAd(ctx, a.me())
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "ad", Text: receipt.Amount.String() + " سکه"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/wheel", a.post(func(ctx context.Context, _ walletRequest) (walletView, error) {
		receipt, err := a.svc.SpinWheel(ctx, a.me())
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "wheel", Text: receipt.Amount.String() + " سکه"}, ""), nil
	}))
	mux.HandleFunc("/api/wallet/referral", a.post(func(ctx context.Context, req walletRequest) (walletView, error) {
		receipt, err := a.svc.ClaimReferral(ctx, a.me(), req.Code)
		if err != nil {
			return walletView{}, err
		}
		return a.state(ctx, &movementView{Kind: "referral", Text: receipt.Amount.String() + " سکه"}, ""), nil
	}))
}

type walletRequest struct {
	Amount  string `json:"amount"`
	TxID    string `json:"txid"`
	Packs   int    `json:"packs"`
	Address string `json:"address"`
	To      string `json:"to"`
	Asset   string `json:"asset"`
	Memo    string `json:"memo"`
	Side    string `json:"side"`
	Coins   string `json:"coins"`
	Price   string `json:"price"`
	ID      string `json:"id"`
	Code    string `json:"code"`
}

// post wraps an action: decode, run, answer with the new state, and turn a
// refusal into a 400 that still carries the state so the screen stays honest.
func (a *walletAPI) post(run func(context.Context, walletRequest) (walletView, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		var req walletRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		ctx := r.Context()
		view, err := run(ctx, req)
		if err != nil {
			failed := a.state(ctx, nil, "")
			failed.Error = faErr(err)
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(failed)
			return
		}
		writeJSON(w, view)
	}
}
