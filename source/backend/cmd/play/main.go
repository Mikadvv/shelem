// Command play serves one playable Shelem table in a browser, driven by the
// real engine.
//
//	go run ./cmd/play        then open http://127.0.0.1:8099
//
// This is a development harness, not the product client. The product client is
// the Expo app (apps/ui, milestone M3) and it talks to the authoritative room
// service over WebSocket. What this command exists for is to see and test the
// actual rules â€” same package, same Code path as the server will use â€” before
// there is a client, and to keep a manual way of playing a hand while the
// engine is being built.
//
// Deliberately minimal: one in-memory hand, one human seat (0), three bots, and
// a POST that applies an action. No auth, no persistence, no multiplayer.
package main

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"shelem/backend/internal/game"
	"shelem/backend/internal/rooms"
)

//go:embed table.html
var tableHTML []byte

// home.html is the lobby. It is injected into the page at the `<!--@home-->`
// marker, so the felt and the home screen are one document: switching screens is
// a class on <body>, not a page load, and the table keeps its state.
//
//go:embed home.html
var homeHTML []byte

// homeMarker is where the lobby is spliced in.
const homeMarker = "<!--@home-->"

// compose assembles the single page the harness serves.
func compose() []byte {
	return bytes.Replace(tableHTML, []byte(homeMarker), homeHTML, 1)
}

// The art is embedded too, so the harness runs from any working directory and
// a restart can never leave the page pointing at missing files.
//
//go:embed web/assets
var assetsFS embed.FS

// matchTarget is the "Ø´Ø±Ø· Ù¾ÛŒØ±ÙˆØ²ÛŒ Ø¨Ø§Ø²ÛŒ" shown in the HUD: the match ends when a
// team reaches this total. It is a harness constant because the match layer
// (M2, internal/match) owns it for real games.
const matchTarget = 660

// humanSeat is the seat the browser plays.
const humanSeat = game.Seat(0)

// table is the single mutable game the harness serves.
type table struct {
	mu     sync.Mutex
	rng    *rand.Rand
	state  *game.State
	dealer game.Seat
	// Match scores, cumulative across hands.
	scores [2]int
	hands  int
	// scored marks that this hand has already been added to the match, so a
	// repeated poll after the last card cannot double-count it.
	scored bool
	// lastErr is shown to the player instead of being swallowed.
	lastErr string
	// think scales how long a bot appears to take over a decision (0 = the
	// bots answer instantly, which is useful for tests and for -think 0).
	think float64
	// botGen invalidates the bot loop of a superseded position.
	botGen int
	// Presentation state the engine (rightly) does not carry: the engine counts
	// tricks per team, but the felt shows every player's own pile and needs the
	// four cards of the trick that just closed so it can animate them away.
	lastTrick  []trickSlot
	lastWinner int
	trickSeq   int
	seatTricks [game.SeatCount]int
	// staked marks the felt as part of a room's hand rather than a practice game.
	// The room layer owns those hands now (internal/rooms); this table is kept
	// for «بازی آفلاین», where there is no stake and nobody else.
	staked bool
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8099", "listen address")
	seed := flag.Int64("seed", 0, "random seed (0 picks one from the clock)")
	live := flag.String("live", "", "serve table.html from this path on every request instead of the embedded copy (UI iteration)")
	think := flag.Float64("think", 1, "how long the bots take over a decision, as a multiplier of a human-ish 1-2s (0 = instant)")
	flag.Parse()

	if *seed == 0 {
		*seed = time.Now().UnixNano()
	}
	t := &table{rng: rand.New(rand.NewSource(*seed)), think: *think}
	// One browser, one session, one ledger account behind it. The session starts
	// as the guest account and is replaced by whoever signs in; every route below
	// reads it rather than a constant.
	sess := newSession()
	walletSvc := newWalletService()
	playersSvc, devSignIn := newPlayers()
	identity := newIdentityAPI(playersSvc, walletSvc, sess, devSignIn)
	// The live rooms: seats, clocks and one projection per seat. The harness's
	// own single table stays for offline practice.
	roomCfg := rooms.DefaultConfig()
	roomSvc := rooms.New(roomCfg)
	roomApi := newRoomAPI(roomSvc, walletSvc, identity, sess)
	go func() {
		// The room clock. Nothing in internal/rooms sleeps: it is driven from
		// here, which is what makes a fake clock possible in its tests.
		ticker := time.NewTicker(200 * time.Millisecond)
		defer ticker.Stop()
		for range ticker.C {
			roomSvc.Tick()
		}
	}()
	t.dealer = game.Seat(t.rng.Intn(4))
	if err := t.newHand(); err != nil {
		log.Fatalf("play: %v", err)
	}
	log.Printf("play: seed %d, dealer seat %d, bots think %.2fx", *seed, t.dealer, *think)

	mux := http.NewServeMux()
	assets, err := fs.Sub(assetsFS, "web/assets")
	if err != nil {
		log.Fatalf("play: assets: %v", err)
	}
	var assetHandler http.Handler = http.FileServer(http.FS(assets))
	if *live != "" {
		// The same switch as for the html, and for the same reason: the art is
		// embedded so a shipped harness runs from anywhere, but while a designer
		// is looking at a freshly cut PNG a rebuild per save is a rebuild per
		// keystroke. -live means "the directory beside table.html is the truth",
		// for the mark-up, the script and the images alike.
		liveAssets := filepath.Join(filepath.Dir(*live), "web/assets")
		assetHandler = http.FileServer(http.Dir(liveAssets))
		log.Printf("play: live assets from %s", liveAssets)
	}
	mux.Handle("/assets/", http.StripPrefix("/assets/", assetHandler))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if *live != "" {
			// Live mode reads both files per request, so a UI edit (either
			// screen) shows up on a reload without a rebuild.
			table, tableErr := os.ReadFile(*live)
			home, homeErr := os.ReadFile(filepath.Join(filepath.Dir(*live), "home.html"))
			if tableErr == nil && homeErr == nil {
				_, _ = w.Write(bytes.Replace(table, []byte(homeMarker), home, 1))
				return
			}
			log.Printf("play: live html: table=%v home=%v", tableErr, homeErr)
		}
		_, _ = w.Write(compose())
	})
	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		t.mu.Lock()
		defer t.mu.Unlock()
		writeJSON(w, t.view())
	})
	newWalletAPI(walletSvc, sess, identity.resolve).register(mux)
	roomApi.register(mux)
	identity.register(mux)
	registerWS(mux, roomSvc, identity, sess, devSignIn)
	if devSignIn {
		log.Printf("play: sign-in is the development door (SHELEM_GOOGLE_CLIENT_ID is not set)")
	} else {
		log.Printf("play: sign-in verifies Google ID tokens")
	}
	mux.HandleFunc("/api/act", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		var req actRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		t.mu.Lock()
		view := func() view {
			t.act(req)
			return t.view()
		}()
		t.mu.Unlock()
		writeJSON(w, view)
	})
	mux.HandleFunc("/api/new", func(w http.ResponseWriter, r *http.Request) {
		t.mu.Lock()
		defer t.mu.Unlock()
		// Next hand: the deal rotates.
		t.dealer = t.dealer.Next()
		if err := t.newHand(); err != nil {
			t.lastErr = err.Error()
		}
		writeJSON(w, t.view())
	})
	// The table settings sheet can retune how long the bots "think": handy while
	// testing (0 makes them instant), and it is the only knob the felt needs.
	mux.HandleFunc("/api/think", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Think float64 `json:"think"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if req.Think < 0 {
			req.Think = 0
		}
		if req.Think > 5 {
			req.Think = 5
		}
		t.mu.Lock()
		defer t.mu.Unlock()
		t.think = req.Think
		writeJSON(w, t.view())
	})

	log.Printf("play: open http://%s", *addr)
	if err := http.ListenAndServe(*addr, mux); err != nil {
		log.Fatalf("play: %v", err)
	}
}

// ---------------------------------------------------------------- driving ---

func (t *table) newHand() error {
	s, err := game.NewHand(t.dealer, game.DefaultConfig(), t.rng)
	if err != nil {
		return err
	}
	t.state = s
	t.hands++
	t.scored = false
	t.lastErr = ""
	t.lastTrick = nil
	t.lastWinner = -1
	t.seatTricks = [game.SeatCount]int{}
	t.scheduleBots()
	return nil
}

// applyAndTrack applies one action and keeps the felt's own record of the trick
// that just closed: the engine counts tricks per team and clears the table the
// moment the fourth card lands, but the felt has to show those four cards for a
// beat before they fly into the winner's pile.
func (t *table) applyAndTrack(a game.Action) error {
	s := t.state
	before := append(game.Trick(nil), s.Trick...)
	if err := s.Apply(a); err != nil {
		return err
	}
	switch {
	case a.Kind == game.ActDiscard:
		// The banked kitty counts as a trick for the hakem (game/state.go).
		t.seatTricks[a.Seat]++
	case len(before) == game.SeatCount-1 && len(s.Trick) == 0 && a.Kind == game.ActPlay:
		t.lastTrick = make([]trickSlot, 0, game.SeatCount)
		for _, p := range before {
			t.lastTrick = append(t.lastTrick, trickSlot{Seat: int(p.Seat), Card: int(p.Card)})
		}
		t.lastTrick = append(t.lastTrick, trickSlot{Seat: int(a.Seat), Card: int(a.Card)})
		t.lastWinner = int(s.Leader)
		t.trickSeq++
		t.seatTricks[s.Leader]++
	}
	return nil
}

// act applies the human's action, then hands the table to the bots. It returns
// immediately: the bots think on their own clock (see scheduleBots), so the
// player watches their opponents move instead of the whole table jerking
// forward in one frame.
func (t *table) act(req actRequest) {
	t.lastErr = ""
	a := game.Action{Seat: humanSeat}
	switch req.Kind {
	case "bid":
		a.Kind = game.ActBid
		a.Points = req.Points
	case "pass":
		a.Kind = game.ActPass
	case "discard":
		a.Kind = game.ActDiscard
		a.Cards = req.Cards
	case "slam":
		a.Kind = game.ActSlam
		a.Slam = game.BidKind(req.Slam)
	case "play":
		a.Kind = game.ActPlay
		a.Card = game.Card(req.Card)
		a.HasCard = true
	default:
		t.lastErr = "unknown action: " + req.Kind
		return
	}
	if err := t.applyAndTrack(a); err != nil {
		t.lastErr = err.Error()
		return
	}
	t.scheduleBots()
}

// scheduleBots starts the bot loop for the position that is on the table now.
// Any older loop is abandoned by bumping the generation, so a new hand or a
// fresh human action can never race an in-flight bot decision.
//
// The caller must hold t.mu.
func (t *table) scheduleBots() {
	t.botGen++
	go t.botLoop(t.botGen)
}

// botLoop plays one bot decision at a time, pausing as long as a human would
// before each one. It stops when the turn reaches the human, when the hand is
// over, or when its generation has been superseded.
func (t *table) botLoop(gen int) {
	for step := 0; step < 500; step++ {
		t.mu.Lock()
		if gen != t.botGen || t.state == nil {
			t.mu.Unlock()
			return
		}
		s := t.state
		if s.Phase == game.PhaseScoring {
			t.scoreHand()
			t.mu.Unlock()
			return
		}
		if s.Turn == humanSeat {
			t.mu.Unlock()
			return
		}
		seat, pause := s.Turn, t.thinkFor(s)
		t.mu.Unlock()

		if pause > 0 {
			time.Sleep(pause)
		}

		t.mu.Lock()
		if gen != t.botGen {
			t.mu.Unlock()
			return
		}
		s = t.state
		if s == nil || s.Turn != seat {
			// The world moved on while this bot was "thinking".
			t.mu.Unlock()
			return
		}
		action, err := game.ChooseNext(s, seat, t.rng)
		if err != nil {
			t.lastErr = err.Error()
			t.mu.Unlock()
			return
		}
		if err := t.applyAndTrack(action); err != nil {
			t.lastErr = fmt.Sprintf("bot seat %d: %v", seat, err)
			t.mu.Unlock()
			return
		}
		if s.Phase == game.PhaseScoring {
			t.scoreHand()
			t.mu.Unlock()
			return
		}
		t.mu.Unlock()
	}
	t.mu.Lock()
	t.lastErr = "the bots did not converge (this is a bug)"
	t.mu.Unlock()
}

// thinkFor is how long this bot appears to think. Bidding and discarding take
// longer than playing a card, and every pause is jittered, because three seats
// answering in lockstep is the tell that nobody is really there.
//
// The caller must hold t.mu (t.rng is not safe for concurrent use).
func (t *table) thinkFor(s *game.State) time.Duration {
	if t.think <= 0 {
		return 0
	}
	base, jitter := 900*time.Millisecond, 1200*time.Millisecond
	switch {
	case s.Phase == game.PhaseAuction:
		base = 1100 * time.Millisecond
	case s.Phase == game.PhaseKitty:
		base = 900 * time.Millisecond
	case s.Phase == game.PhasePlay && len(s.Trick) == 0:
		// Leading a fresh trick: hang back, because the felt is still flying the
		// previous trick into the winner's pile.
		base, jitter = 1300*time.Millisecond, 900*time.Millisecond
	case s.Phase == game.PhasePlay:
		base, jitter = 700*time.Millisecond, 1100*time.Millisecond
	}
	d := base + time.Duration(t.rng.Int63n(int64(jitter)))
	return time.Duration(float64(d) * t.think)
}

// scoreHand adds a settled hand to the match, exactly once.
func (t *table) scoreHand() {
	s := t.state
	if s == nil || s.Phase != game.PhaseScoring || s.Outcome == nil || t.scored {
		return
	}
	team := s.Bidder.Team()
	t.scores[team] += s.Outcome.DeclarerDelta
	t.scores[1-team] += s.Outcome.OpponentDelta
	t.scored = true
}

// ------------------------------------------------------------------- view ---

type actRequest struct {
	Kind   string      `json:"kind"`
	Points int         `json:"points"`
	Slam   int         `json:"slam"`
	Cards  []game.Card `json:"cards"`
	Card   game.Card   `json:"card"`
}

type trickSlot struct {
	Seat int `json:"seat"`
	Card int `json:"card"`
}

type view struct {
	Phase     int         `json:"phase"`
	Turn      int         `json:"turn"`
	You       int         `json:"you"`
	Dealer    int         `json:"dealer"`
	Bid       int         `json:"bid"`
	Bidder    int         `json:"bidder"`
	Trump     int         `json:"trump"`
	TrumpSet  bool        `json:"trumpSet"`
	Passed    [4]bool     `json:"passed"`
	Hand      []int       `json:"hand"`
	Legal     []int       `json:"legal"`
	Counts    [4]int      `json:"counts"`
	Trick     []trickSlot `json:"trick"`
	Kitty     int         `json:"kitty"`
	Discard   []int       `json:"discard"`
	Collected [2]int      `json:"collected"`
	TricksWon [2]int      `json:"tricksWon"`
	// SeatTricks is each player's own haul: the felt shows a face-down pile per
	// player, and the two partners' piles add up to their team's TricksWon.
	SeatTricks [4]int `json:"seatTricks"`
	// LastTrick / LastWinner / TrickSeq describe the trick that just closed, so
	// the felt can hold those cards on the table for a beat and then fly them
	// into the winner's pile.
	LastTrick  []trickSlot `json:"lastTrick"`
	LastWinner int         `json:"lastWinner"`
	TrickSeq   int         `json:"trickSeq"`
	Scores     [2]int      `json:"scores"`
	Declarer   int         `json:"declarer"`
	Outcome    *outcome    `json:"outcome"`
	Dead       bool        `json:"dead"`
	Feed       []feedItem  `json:"feed"`
	Error      string      `json:"error"`
	MinBid     int         `json:"minBid"`
	MaxBid     int         `json:"maxBid"`
	Hands      int         `json:"hands"`
	// Match target and slam thresholds come from the engine's constants so the
	// HUD can never drift from the rules the server actually enforces.
	Target int `json:"target"`
	SlamAt int `json:"slamAt"`
	// BidKind is the contract type: 0 points, 1..3 the slam variants.
	BidKind int `json:"bidKind"`
	// Think is the current bot pace multiplier, so the table settings sheet can
	// show which speed is on.
	Think float64 `json:"think"`
}

type outcome struct {
	Kind          int  `json:"kind"`
	Bid           int  `json:"bid"`
	Collected     int  `json:"collected"`
	Opponents     int  `json:"opponents"`
	TookAll       bool `json:"tookAll"`
	Made          bool `json:"made"`
	DeclarerDelta int  `json:"declarerDelta"`
	OpponentDelta int  `json:"opponentDelta"`
	DeclarerTeam  int  `json:"declarerTeam"`
}

type feedItem struct {
	Kind   string `json:"kind"`
	Seat   int    `json:"seat"`
	Card   int    `json:"card"`
	Points int    `json:"points"`
	Team   int    `json:"team"`
}

func (t *table) view() view {
	s := t.state
	v := view{
		You:     int(humanSeat),
		Dealer:  int(s.Dealer),
		Bid:     s.CurrentBid,
		Bidder:  -1,
		Trump:   -1,
		Passed:  s.Passed,
		Kitty:   len(s.Kitty),
		Dead:    s.Dead,
		Error:   t.lastErr,
		MinBid:  game.MinBid,
		MaxBid:  game.MaxPointBid,
		Hands:   t.hands,
		Target:  matchTarget,
		SlamAt:  game.SlamUnlocksAt,
		BidKind: int(s.BidKind),
		Think:   t.think,
		// Non-nil from the start: a nil slice marshals to JSON null, and a
		// null where the contract says list is a bug the client would have to
		// defend against on every field.
		Hand:    []int{},
		Legal:   []int{},
		Trick:   []trickSlot{},
		Discard: []int{},
		Feed:    []feedItem{},
	}
	v.Phase = int(s.Phase)
	v.Turn = int(s.Turn)
	if s.HasBidder {
		v.Bidder = int(s.Bidder)
		v.Declarer = int(s.Bidder)
	}
	if s.TrumpSet {
		v.Trump = int(s.Trump)
	}
	v.Collected = s.Collected
	v.TricksWon = s.TricksWon
	v.Scores = t.scores
	v.SeatTricks = t.seatTricks
	v.LastWinner = t.lastWinner
	v.TrickSeq = t.trickSeq

	if t.lastTrick != nil {
		v.LastTrick = t.lastTrick
	}

	for _, c := range s.Hands[humanSeat] {
		v.Hand = append(v.Hand, int(c))
	}
	for _, c := range s.LegalCardsFor(humanSeat) {
		v.Legal = append(v.Legal, int(c))
	}
	for seat := 0; seat < 4; seat++ {
		v.Counts[seat] = len(s.Hands[seat])
	}
	for _, p := range s.Trick {
		v.Trick = append(v.Trick, trickSlot{Seat: int(p.Seat), Card: int(p.Card)})
	}
	// The hakem's four banked cards stay face-down until the hand is scored.
	if s.Phase == game.PhaseScoring {
		for _, c := range s.Discard {
			v.Discard = append(v.Discard, int(c))
		}
		if s.Outcome != nil {
			o := s.Outcome
			v.Outcome = &outcome{
				Kind:          int(o.Kind),
				Bid:           o.Bid,
				Collected:     o.Collected,
				Opponents:     o.Opponents,
				TookAll:       o.TookAllTricks,
				Made:          o.Made,
				DeclarerDelta: o.DeclarerDelta,
				OpponentDelta: o.OpponentDelta,
				DeclarerTeam:  s.Bidder.Team(),
			}
		}
	}
	for _, f := range s.Feed {
		v.Feed = append(v.Feed, feedItem{
			Kind: string(f.Kind), Seat: f.Seat, Card: f.Card, Points: f.Points, Team: f.Team,
		})
	}
	return v
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(v); err != nil && !errors.Is(err, http.ErrHandlerTimeout) {
		log.Printf("play: writing json: %v", err)
	}
}
