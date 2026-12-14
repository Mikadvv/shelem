package main

// Identity: who the browser is, and the unique handle that names them.
//
// `internal/players` owns the rules (verify a Google token, keep a handle
// unique, cooldown a change). This file is the harness's edge: one session (there
// is one browser), the sign-in endpoint, the handle chooser, and the one piece of
// product behaviour that only exists because the harness starts with a guest
// account — claiming the guest's coins for the account that signs in.
//
// The dev door is opened here on purpose and only here: `players.NewDevVerifier`
// is what the harness passes, and it labels every player it makes `google-dev`.
// Set SHELEM_GOOGLE_CLIENT_ID and this file uses the real Google verifier
// instead, with no other change.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"

	"shelem/backend/internal/players"
	"shelem/backend/internal/wallet"
)

// session is the browser's current account. One process, one browser: the
// harness does not need cookies, and pretending otherwise would hide the fact
// that the server keys everything off the identity rather than off a token it
// forgot to check.
type session struct {
	mu sync.Mutex
	id string
}

func newSession() *session { return &session{id: guestID} }

func (s *session) Current() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.id
}

func (s *session) Set(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.id = id
}

// identityAPI is the sign-in surface.
type identityAPI struct {
	svc     *players.Service
	wallet  *wallet.Service
	session *session
	devMode bool
	// claimed remembers which guests already handed their balance over, so the
	// claim happens once even if the same player signs in twice.
	claimed map[string]bool
	mu      sync.Mutex
}

// newPlayers builds the service the harness signs in with: Google when a client
// id is configured, the labelled development door otherwise.
func newPlayers() (*players.Service, bool) {
	clientID := strings.TrimSpace(os.Getenv("SHELEM_GOOGLE_CLIENT_ID"))
	if clientID != "" {
		verifier := &players.GoogleVerifier{ClientID: clientID}
		return players.New(verifier, players.DefaultConfig()), false
	}
	return players.New(players.NewDevVerifier(), players.DefaultConfig()), true
}

func newIdentityAPI(svc *players.Service, walletSvc *wallet.Service, sess *session, devMode bool) *identityAPI {
	return &identityAPI{svc: svc, wallet: walletSvc, session: sess, devMode: devMode, claimed: map[string]bool{}}
}

func (a *identityAPI) register(mux *http.ServeMux) {
	mux.HandleFunc("/api/me", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, a.view(r.Context(), ""))
	})
	// Availability is a GET so the lobby can ask while the player is still
	// typing, rather than after they have pressed a button.
	mux.HandleFunc("/api/handle/available", func(w http.ResponseWriter, r *http.Request) {
		handle := r.URL.Query().Get("handle")
		ok, why, err := a.svc.Available(r.Context(), handle)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"handle": handle, "ok": ok, "reason": why})
	})
	mux.HandleFunc("/api/signin", a.post(func(ctx context.Context, body []byte) (identityView, error) {
		var req struct {
			Token string `json:"token"`
			Email string `json:"email"`
			Name  string `json:"name"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return identityView{}, fmt.Errorf("%w: %v", players.ErrUnauthenticated, err)
		}
		token := req.Token
		if token == "" {
			token = fmt.Sprintf(`{"email":%q,"name":%q}`, req.Email, req.Name)
		}
		player, created, err := a.svc.SignIn(ctx, token)
		if err != nil {
			return identityView{}, err
		}
		a.session.Set(player.ID)
		a.afterSignIn(ctx, player, created, true)
		notice := "خوش آمدید"
		if !created {
			notice = "خوش برگشتید، " + player.DisplayName()
		}
		return a.view(ctx, notice), nil
	}))
	mux.HandleFunc("/api/contacts", a.post(func(ctx context.Context, body []byte) (identityView, error) {
		var req struct {
			Handle string `json:"handle"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return identityView{}, err
		}
		playerID := a.session.Current()
		if playerID == guestID {
			return identityView{}, fmt.Errorf("%w: first sign in with Google", players.ErrUnauthenticated)
		}
		if _, err := a.svc.AddContact(playerID, req.Handle); err != nil {
			return identityView{}, err
		}
		return a.view(ctx, "به لیست دوستان اضافه شد"), nil
	}))
	mux.HandleFunc("/api/handle", a.post(func(ctx context.Context, body []byte) (identityView, error) {
		var req struct {
			Handle string `json:"handle"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return identityView{}, err
		}
		playerID := a.session.Current()
		if playerID == guestID {
			return identityView{}, fmt.Errorf("%w: first sign in with Google", players.ErrUnauthenticated)
		}
		if _, err := a.svc.ClaimHandle(ctx, playerID, req.Handle); err != nil {
			return identityView{}, err
		}
		return a.view(ctx, "آیدی شما ثبت شد"), nil
	}))
	// The profile screen's one write. It is a single door on purpose: the player
	// presses «ذخیره» once on a screen holding the name, the picture and — for a
	// new account — the handle, and a save that half-applied would leave them with
	// a name they never chose.
	//
	// The handle is optional here because an existing account may be editing only
	// its name; when it is present it goes through ClaimHandle, which owns the
	// uniqueness index and the weekly cooldown, so this door cannot invent a
	// second way to take a name.
	mux.HandleFunc("/api/profile", a.post(func(ctx context.Context, body []byte) (identityView, error) {
		var req struct {
			Name   string `json:"name"`
			Handle string `json:"handle"`
			Avatar string `json:"avatar"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			return identityView{}, err
		}
		playerID := a.session.Current()
		if playerID == guestID {
			return identityView{}, fmt.Errorf("%w: first sign in with Google", players.ErrUnauthenticated)
		}
		if strings.TrimSpace(req.Handle) != "" {
			if _, err := a.svc.ClaimHandle(ctx, playerID, req.Handle); err != nil {
				return identityView{}, err
			}
		}
		if _, err := a.svc.SetProfile(playerID, req.Name, req.Avatar); err != nil {
			return identityView{}, err
		}
		return a.view(ctx, "پروفایل ذخیره شد"), nil
	}))
}

// view is what the lobby reads: who is signed in, whether they still need a
// handle, and the handle's rules so the form can state them.
func (a *identityAPI) view(ctx context.Context, notice string) identityView {
	out := identityView{
		SignedIn:   a.session.Current() != guestID,
		DevSignIn:  a.devMode,
		GuestCoins: a.balance(ctx, guestID, wallet.AssetCoins),
		Notice:     notice,
		HandleMin:  3,
		HandleMax:  20,
	}
	player, ok := a.svc.ByID(a.session.Current())
	if !ok {
		out.GuestID = a.session.Current()
		if a.devMode {
			out.Email = "player@gmail.com"
			out.Name = "بازیکن مهمان"
		}
		return out
	}
	out.PlayerID = player.ID
	out.Handle = player.Handle
	out.Name = player.Name
	out.Email = player.Email
	out.Avatar = player.Avatar
	out.Provider = player.Provider
	out.NeedsHandle = player.Handle == ""
	out.JoinedAt = player.CreatedAt.Unix()
	// The friends list: the people this player invited or added, by handle.
	for _, contact := range a.svc.Contacts(player.ID) {
		out.Contacts = append(out.Contacts, contactView{
			Handle: contact.Handle, Name: contact.Name, Invited: contact.Invited,
		})
	}
	// The lobby shows the people the player can play with (or invite): everybody
	// with a handle, which is the same index a transfer resolves against.
	for _, other := range a.svc.Players() {
		if other.Handle == "" {
			continue
		}
		out.Players = append(out.Players, handleView{
			Handle: other.Handle, Name: other.Name, ID: other.ID,
			Me: other.ID == player.ID,
		})
	}
	return out
}

// afterSignIn is everything that happens to a player the first time they are
// seen, wherever they were seen: the joining gift, and the guest account's
// balance if they were playing as a guest before signing in.
//
// It is one function because there are two doors into the product — the lobby's
// sign-in button and a socket that names a player — and a player who arrives
// through either must end up with the same account. Getting that wrong the first
// time is what this comment is here for: the socket's players were created with no
// coins, so the table could not take an entry fee.
// claimGuest says whether the guest account's balance belongs to this player.
// It is true only for the browser's own sign-in: the guest account is *this*
// window's pre-sign-in account, and three sockets signing in as three friends
// must not each take it. Getting that wrong is how the three of them emptied the
// host's wallet and the table could not take an entry fee.
func (a *identityAPI) afterSignIn(ctx context.Context, player players.Player, created, claimGuest bool) {
	if !created {
		return
	}
	_, _ = a.wallet.Welcome(ctx, player.ID)
	if claimGuest {
		a.claimGuestBalance(ctx, player.ID)
	}
}

// claimGuestBalance moves the guest account's coins and USDT to the account that
// just signed in.
//
// This is not a nicety: before sign-in, the harness's lobby is usable, and a
// player who buys coins as a guest and then signs in must not watch their balance
// disappear. It is a transfer — the same two postings a player-to-player move
// makes — so the ledger shows exactly where the coins went, and it happens once.
func (a *identityAPI) claimGuestBalance(ctx context.Context, playerID string) {
	if playerID == guestID {
		return
	}
	a.mu.Lock()
	if a.claimed[playerID] {
		a.mu.Unlock()
		return
	}
	a.claimed[playerID] = true
	a.mu.Unlock()

	for _, asset := range []string{wallet.AssetCoins, wallet.AssetUSDT} {
		balances, err := a.wallet.Balances(ctx, guestID)
		if err != nil {
			continue
		}
		amount := balances.Coins
		if asset == wallet.AssetUSDT {
			amount = balances.USDT
		}
		if amount.IsZero() || amount.Sign() <= 0 {
			continue
		}
		_, _ = a.wallet.Transfer(ctx, guestID, playerID, asset, amount.String(), "انتقال از حساب مهمان")
	}
}

func (a *identityAPI) balance(ctx context.Context, userID, asset string) string {
	balances, err := a.wallet.Balances(ctx, userID)
	if err != nil {
		return "0"
	}
	if asset == wallet.AssetUSDT {
		return balances.USDT.String()
	}
	return balances.Coins.String()
}

// resolve turns what a form was filled in with into an account id: "@sara",
// "sara", or a raw id. A transfer to a handle is the whole point of having one.
//
// An explicit @handle that resolves to nobody is an error rather than a
// passthrough: a typo must not credit an account that does not exist, and
// "the money went somewhere" is the one answer a ledger must never give.
func (a *identityAPI) resolve(token string) (string, error) {
	trimmed := strings.TrimSpace(token)
	if trimmed == "" {
		return "", nil
	}
	if player, err := a.svc.Resolve(trimmed); err == nil {
		return player.ID, nil
	}
	if strings.HasPrefix(trimmed, "@") {
		return "", fmt.Errorf("%w: %s", players.ErrNoPlayer, trimmed)
	}
	return trimmed, nil
}

// post wraps a JSON body: decode, run, answer, and turn a refusal into a 400 that
// still carries the view so the screen stays honest.
func (a *identityAPI) post(run func(context.Context, []byte) (identityView, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		// The body is read as raw JSON: a sign-in token has to pass through
		// untouched, so it cannot be decoded into a typed struct first.
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<16))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if len(bytes.TrimSpace(body)) == 0 {
			body = []byte("{}")
		}
		view, err := run(r.Context(), body)
		if err != nil {
			failed := a.view(r.Context(), "")
			failed.Error = faErr(err)
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(failed)
			return
		}
		writeJSON(w, view)
	}
}

type identityView struct {
	SignedIn    bool   `json:"signedIn"`
	DevSignIn   bool   `json:"devSignIn"`
	PlayerID    string `json:"playerId,omitempty"`
	GuestID     string `json:"guestId,omitempty"`
	Handle      string `json:"handle,omitempty"`
	Name        string `json:"name,omitempty"`
	Email       string `json:"email,omitempty"`
	Avatar      string `json:"avatar,omitempty"`
	Provider    string `json:"provider,omitempty"`
	NeedsHandle bool   `json:"needsHandle"`
	GuestCoins  string `json:"guestCoins"`
	HandleMin   int    `json:"handleMin"`
	HandleMax   int    `json:"handleMax"`
	JoinedAt    int64  `json:"joinedAt,omitempty"`
	// Players are the other handles in the product: who a friend can be.
	Players []handleView `json:"players,omitempty"`
	// Contacts is the player's own friend list.
	Contacts []contactView `json:"contacts,omitempty"`
	Notice   string        `json:"notice,omitempty"`
	Error    string        `json:"error,omitempty"`
}

// contactView is one friend, as the list draws them.
type contactView struct {
	Handle  string `json:"handle"`
	Name    string `json:"name,omitempty"`
	Invited bool   `json:"invited,omitempty"`
}

type handleView struct {
	Handle string `json:"handle"`
	Name   string `json:"name"`
	ID     string `json:"id"`
	Me     bool   `json:"me"`
}
