package main

// The lobby's rooms: HTTP over the live room layer.
//
// `internal/rooms` owns the table (seats, clocks, the hand, one projection per
// seat); `internal/wallet` owns the money; this file is the seam — it creates a
// room, takes the entry fee when the table fills, funds the house's own seats,
// and settles the pot when the hand ends. Nothing here keeps a second copy of a
// room: the lobby reads the live rooms plus the wallet's stake record, so there
// is no parallel state to drift.
//
// Two kinds of table, one mechanism: a public room is matchmaking (and fills
// itself if nobody comes, so a player is never left staring at a table for four),
// a private room is a code you send to your friends. Same seats, same pot.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"shelem/backend/internal/game"
	"shelem/backend/internal/rooms"
	"shelem/backend/internal/wallet"
)

// StakeChoice is what the lobby offers as an entry fee. All whole coins, all
// inside the wallet's limits, so a chip can never fail validation.
var StakeChoice = []string{"50", "100", "250", "500", "1000"}

type roomAPI struct {
	rooms    *rooms.Service
	wallet   *wallet.Service
	identity *identityAPI
	session  *session
}

func newRoomAPI(service *rooms.Service, walletSvc *wallet.Service, identity *identityAPI, sess *session) *roomAPI {
	api := &roomAPI{rooms: service, wallet: walletSvc, identity: identity, session: sess}
	// The money hooks. They run with the room layer's lock held, so they must not
	// call back into the room layer: they only settle the pot, which they can do
	// from the seats the hook was handed and their own stake record.
	service.OnHandEnded = func(room *rooms.Room, state *game.State, winners []string) {
		api.settle(room, winners)
	}
	service.OnForfeit = func(room *rooms.Room, left rooms.Player, winners []string) {
		api.settle(room, winners)
	}
	// The entry fee is taken here rather than by whoever pressed «شروع», because
	// a table can fill three ways (the house, an invite, four players connecting)
	// and the money has to follow the deal in all of them.
	service.OnHandStarting = func(room *rooms.Room) error {
		return api.charge(context.Background(), room)
	}
	return api
}

// charge takes every seat's entry in one entry, and refuses the deal if a seat
// cannot pay. It is idempotent: a retried deal finds the first charge.
func (a *roomAPI) charge(ctx context.Context, room *rooms.Room) error {
	tableID := tableIDOr(room.ID)
	stake := room.Stake
	if strings.TrimSpace(stake) == "" {
		// A practice table: no money, no stake record.
		return nil
	}
	if _, known := a.wallet.StakeOf(tableID); known {
		return nil
	}
	seats := make([]string, 0, len(room.Seats))
	for _, seat := range room.Seats {
		seats = append(seats, seat.Player.ID)
	}
	if len(seats) < len(room.Seats) || len(seats) == 0 {
		return errors.New("این میز صندلی ندارد")
	}
	if err := a.fundBots(ctx, stake, seats); err != nil {
		return err
	}
	if _, err := a.wallet.OpenStake(ctx, tableID, seats, stake); err != nil {
		return errors.New(faErr(err))
	}
	if _, err := a.wallet.StartStake(ctx, tableID); err != nil {
		_, _ = a.wallet.CancelStake(ctx, tableID, "میز شروع نشد")
		return errors.New(faErr(err))
	}
	return nil
}

// settle pays the pot: the winners take it, and a hand nobody won refunds every
// stake. The room layer has already decided who won; this only moves the coins.
func (a *roomAPI) settle(room *rooms.Room, winners []string) {
	tableID := tableIDOr(room.ID)
	if _, ok := a.wallet.StakeOf(tableID); !ok {
		return
	}
	ctx := context.Background()
	if _, err := a.wallet.SettleStake(ctx, tableID, winners); err != nil {
		log.Printf("rooms: settling %s: %v", tableID, err)
	}
}

// me is the account at this browser: whoever signed in, or the guest.
func (a *roomAPI) me() string { return a.session.Current() }

// player is the identity behind the session, for the name on a seat.
func (a *roomAPI) player() rooms.Player {
	player := rooms.Player{ID: a.me()}
	if known, ok := a.identity.svc.ByID(a.me()); ok {
		player.Handle = known.Handle
		player.Name = known.Name
	}
	return player
}

// ---------------------------------------------------------------- the API ---

func (a *roomAPI) register(mux *http.ServeMux) {
	mux.HandleFunc("/api/rooms", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, a.view(r.Context(), ""))
	})
	mux.HandleFunc("/api/rooms/create", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		if err := a.wallet.ValidateStake(req.Stake); err != nil {
			return roomView{}, err
		}
		if seated, ok := a.seated(); ok {
			// One table at a time: a player who is already sitting somewhere is
			// shown that table rather than given a second one.
			return a.view(ctx, "شما روی میز "+seated.ID+" هستید"), nil
		}
		a.rooms.Create(roomKind(req.Kind), req.Stake, a.player())
		return a.view(ctx, "میز ساخته شد"), nil
	}))
	mux.HandleFunc("/api/rooms/quick", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		stake := req.Stake
		league, hasLeague := rooms.LeagueByKey(a.leagues(), req.League)
		if hasLeague {
			stake = league.Stake
		}
		if stake == "" {
			stake = StakeChoice[1]
		}
		if err := a.wallet.ValidateStake(stake); err != nil {
			return roomView{}, err
		}
		if _, seated := a.seated(); seated {
			// One table at a time. A player who is already sitting somewhere is
			// shown that table rather than given a second one: a ghost table is a
			// seat nobody can use and a pot nobody can win.
			return a.view(ctx, "شما همین حالا روی یک میز نشسته‌اید"), nil
		}
		room := a.rooms.Create(rooms.Public, stake, a.player())
		if hasLeague {
			a.rooms.SetLeague(room.ID, league.Key, league.Skill, league.Target)
		}
		if err := a.start(ctx, room.ID, true); err != nil {
			// The table could not start (a seat that cannot pay, most often):
			// close it rather than leave it waiting for ever.
			a.rooms.Cancel(room.ID, faErr(err))
			return roomView{}, err
		}
		return a.view(ctx, "به میز آنلاین نشستید"), nil
	}))
	mux.HandleFunc("/api/rooms/join", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		code := strings.ToUpper(strings.TrimSpace(req.Code))
		if _, err := a.rooms.Join(code, a.player()); err != nil {
			return roomView{}, faRoomErr(err)
		}
		return a.view(ctx, "به میز دوستتان نشستید"), nil
	}))
	mux.HandleFunc("/api/rooms/start", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		if err := a.start(ctx, req.ID, true); err != nil {
			return roomView{}, faRoomErr(err)
		}
		return a.view(ctx, "میز شروع شد"), nil
	}))
	mux.HandleFunc("/api/rooms/ready", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		if err := a.rooms.Ready(req.ID, a.me(), req.Ready); err != nil {
			return roomView{}, faRoomErr(err)
		}
		return a.view(ctx, ""), nil
	}))
	mux.HandleFunc("/api/rooms/leave", a.post(func(ctx context.Context, req roomRequest) (roomView, error) {
		if err := a.rooms.Leave(req.ID, a.me()); err != nil {
			return roomView{}, faRoomErr(err)
		}
		return a.view(ctx, "از میز بیرون آمدید"), nil
	}))
}

// start fills the empty seats with the house and charges the entry fee.
//
// The order is the whole safety argument: fund the house's seats, then post ONE
// entry that takes every seat's coins at once, then deal. If any seat cannot pay,
// nothing is charged and the room stays in the lobby.
func (a *roomAPI) start(ctx context.Context, id string, fill bool) error {
	room, ok := a.rooms.Room(id)
	if !ok {
		return rooms.ErrNoRoom
	}
	if room.State != rooms.Waiting {
		// Already running: pressing start again is not an error, it is a client
		// that has not caught up.
		return nil
	}
	if fill {
		if err := a.fill(ctx, room); err != nil {
			return err
		}
	}
	filled, ok := a.rooms.Room(id)
	if !ok {
		return rooms.ErrNoRoom
	}
	if len(filled.Seats) < game.SeatCount {
		// A private table waiting for friends: nothing is charged yet, which is
		// the point — a table that never fills costs nobody anything.
		return nil
	}
	// The deal follows the money, and the money is taken by the deal hook; all
	// this has to do is say the table is ready.
	for _, seat := range filled.Seats {
		if err := a.rooms.Ready(id, seat.Player.ID, true); err != nil {
			return err
		}
	}
	return nil
}

// leagues is the ladder, built from the wallet's rake so the price on a button and
// the price the ledger takes cannot drift apart.
func (a *roomAPI) leagues() []rooms.League {
	return rooms.Leagues(a.wallet.RakeBps(), game.SeatCount)
}

// seated is the live table this player is already sitting at, if any.
func (a *roomAPI) seated() (*rooms.Room, bool) {
	me := a.me()
	for _, room := range a.rooms.Rooms() {
		if room.State != rooms.Waiting && room.State != rooms.Running {
			continue
		}
		for _, seat := range room.Seats {
			if seat.Player.ID == me {
				return room, true
			}
		}
	}
	return nil, false
}

// fill seats the house in every empty chair.
func (a *roomAPI) fill(ctx context.Context, room *rooms.Room) error {
	for _, bot := range rooms.BotSeats {
		if len(room.Seats) >= game.SeatCount {
			break
		}
		player := rooms.Player{ID: bot, Handle: strings.ReplaceAll(bot, "-", "_"), Name: "ربات"}
		if _, err := a.rooms.Join(room.ID, player); err != nil {
			if errors.Is(err, rooms.ErrFull) {
				break
			}
			return err
		}
		room, _ = a.rooms.Room(room.ID)
	}
	return nil
}

// fundBots tops the house's own accounts up so they can always cover the entry.
//
// They are real wallet accounts, and this is the one place coins are created
// outside a player's own flows: a bot buys packs with a simulated USDT deposit,
// exactly the way the browser's player does. On the server there are no bots —
// the seats are people.
func (a *roomAPI) fundBots(ctx context.Context, stake string, seats []string) error {
	needed, err := strconv.Atoi(stake)
	if err != nil {
		return fmt.Errorf("ورودی میز درست نیست: %q", stake)
	}
	for _, seat := range seats {
		if !strings.HasPrefix(seat, "bot-") {
			continue
		}
		balances, err := a.wallet.Balances(ctx, seat)
		if err != nil {
			return err
		}
		short := needed - coinsOf(balances.Coins)
		if short <= 0 {
			continue
		}
		packs := (short / wallet.CoinsPerPack) + 1
		if _, err := a.wallet.DepositUSDT(ctx, seat, "100", fmt.Sprintf("bot-topup-%s-%d", seat, time.Now().UnixNano())); err != nil {
			return err
		}
		if _, err := a.wallet.BuyCoins(ctx, seat, packs); err != nil {
			return err
		}
	}
	return nil
}

// --------------------------------------------------------------- the view ---

// roomView is what the lobby draws: the live rooms, my own table if I am at one,
// the stake chips, and the last pot the wallet paid me.
type roomView struct {
	Rooms []roomSnap `json:"rooms"`
	Mine  *roomSnap  `json:"mine,omitempty"`
	// Leagues is the ladder: the tiers a player may sit down at, cheapest first.
	// It is the rooms package's catalogue, so the price on the button and the price
	// the ledger takes cannot drift apart.
	Leagues     []rooms.League `json:"leagues"`
	MineBalance string         `json:"mineBalance"`
	Stakes      []string       `json:"stakes"`
	Staked      string         `json:"staked"`
	FeeBps      int            `json:"feeBps"`
	Result      *roomFact      `json:"result,omitempty"`
	Notice      string         `json:"notice,omitempty"`
	Error       string         `json:"error,omitempty"`
}

// roomSnap keeps the field names the lobby already draws.
type roomSnap struct {
	ID      string            `json:"id"`
	Code    string            `json:"code,omitempty"`
	Kind    string            `json:"kind"`
	Stake   string            `json:"stake"`
	State   string            `json:"state"`
	Seats   []string          `json:"seats"`
	Names   []string          `json:"names"`
	Payout  map[string]string `json:"payout,omitempty"`
	Mine    bool              `json:"mine"`
	Bots    int               `json:"bots"`
	Pot     string            `json:"pot"`
	Fee     string            `json:"fee"`
	Prize   string            `json:"prize"`
	Result  string            `json:"result,omitempty"`
	Filled  int               `json:"filled"`
	SeatsN  int               `json:"seatsN"`
	Created int64             `json:"createdAt"`
	// Error is why a waiting table has not started (a seat that cannot pay, most
	// often), so the lobby can say it instead of showing a table that never deals.
	Error string `json:"error,omitempty"`
}

// roomFact is the last thing that happened to the browser's pot.
type roomFact struct {
	RoomID string `json:"roomId"`
	Won    bool   `json:"won"`
	Draw   bool   `json:"draw"`
	Text   string `json:"text"`
	Delta  string `json:"delta"`
	Stake  string `json:"stake"`
}

func (a *roomAPI) view(ctx context.Context, notice string) roomView {
	out := roomView{
		Stakes:  StakeChoice,
		Leagues: rooms.Leagues(a.wallet.RakeBps(), game.SeatCount),
		FeeBps:  a.wallet.RakeBps(),
		Notice:  notice,
	}
	me := a.me()
	// "My table" is the newest one I am sitting at, and a live table beats a
	// finished one: a player who has just started a hand must not be shown the
	// result of the hand before it. (Iterating newest-first and overwriting is
	// how that went wrong: it kept the *oldest* room I was ever at.)
	var mine *rooms.Room
	for _, room := range a.rooms.Rooms() {
		if !contains(a.seatsOf(room), me) {
			continue
		}
		if mine == nil {
			mine = room
		}
		if room.State == rooms.Waiting || room.State == rooms.Running {
			mine = room
			break
		}
	}
	for _, room := range a.rooms.Rooms() {
		snap := a.snapshot(room)
		if mine != nil && snap.ID == mine.ID {
			snap.Mine = true
		}
		if snap.State == rooms.Waiting || snap.Mine {
			out.Rooms = append(out.Rooms, snap)
		}
		if snap.Mine {
			copied := snap
			out.Mine = &copied
		}
	}
	// Newest first, and my own table first inside that: it is the one with
	// buttons on it.
	sortByNewest(out.Rooms)
	if len(out.Rooms) > 8 {
		out.Rooms = out.Rooms[:8]
	}
	if out.Mine != nil {
		for index := range out.Rooms {
			if out.Rooms[index].ID != out.Mine.ID {
				continue
			}
			mine := out.Rooms[index]
			rest := append(append([]roomSnap{}, out.Rooms[:index]...), out.Rooms[index+1:]...)
			out.Rooms = append([]roomSnap{mine}, rest...)
			break
		}
	}
	// The result card is my own table if it has just finished, otherwise the most
	// recent table I played: a player who walked back to the lobby still wants to
	// know whether they won.
	if out.Mine != nil && out.Mine.State == rooms.Done {
		out.Result = a.result(out.Mine)
	} else {
		for _, room := range a.rooms.Rooms() {
			if room.State != rooms.Done || !contains(a.seatsOf(room), me) {
				continue
			}
			snap := a.snapshot(room)
			if out.Result = a.result(&snap); out.Result != nil {
				break
			}
		}
	}
	if balances, err := a.wallet.Balances(ctx, me); err == nil {
		out.MineBalance = balances.Coins.String()
	}
	if staked, err := a.wallet.StakedCoins(ctx); err == nil {
		out.Staked = staked.String()
	}
	return out
}

// snapshot turns a live room plus the wallet's stake record into the shape the
// lobby draws. The pot, the rake and each seat's gain or loss come from the
// ledger's own record, so the client never does money arithmetic.
func (a *roomAPI) snapshot(room *rooms.Room) roomSnap {
	snap := roomSnap{
		ID:      room.ID,
		Code:    room.Code,
		Kind:    room.Kind,
		Stake:   room.Stake,
		State:   room.State,
		Seats:   make([]string, 0, len(room.Seats)),
		Names:   make([]string, 0, len(room.Seats)),
		Payout:  map[string]string{},
		Filled:  len(room.Seats),
		SeatsN:  game.SeatCount,
		Created: room.Created.UnixNano(),
		Result:  room.How,
	}
	for _, seat := range room.Seats {
		snap.Seats = append(snap.Seats, seat.Player.ID)
		snap.Names = append(snap.Names, seat.Player.DisplayName())
		if seat.Bot {
			snap.Bots++
		}
	}
	if coins, err := strconv.Atoi(room.Stake); err == nil {
		pot := coins * game.SeatCount
		snap.Pot = strconv.Itoa(pot)
		rake := pot * a.wallet.RakeBps() / 10000
		snap.Fee = strconv.Itoa(rake)
		snap.Prize = strconv.Itoa(pot - rake)
	}
	if stake, ok := a.wallet.StakeOf(tableIDOr(room.ID)); ok &&
		(stake.State == wallet.StakeSettled || stake.State == wallet.StakeCancelled) {
		snap.Payout = a.deltas(room, &stake)
	}
	return snap
}

// deltas is what each seat gained or lost, computed from the settlement the
// ledger actually made rather than from a second copy of the rules.
func (a *roomAPI) deltas(room *rooms.Room, stake *wallet.Stake) map[string]string {
	out := map[string]string{}
	stakeCoins, err := strconv.Atoi(room.Stake)
	if err != nil {
		return out
	}
	if len(stake.Paid) == 0 {
		for _, seat := range room.Seats {
			out[seat.Player.ID] = "0"
		}
		return out
	}
	pot := stakeCoins * game.SeatCount
	rake := pot * a.wallet.RakeBps() / 10000
	share := (pot - rake) / len(stake.Paid)
	residue := (pot - rake) - share*len(stake.Paid)
	for index, playerID := range stake.Paid {
		coins := share
		if index < residue {
			coins++
		}
		out[playerID] = strconv.Itoa(coins - stakeCoins)
	}
	for _, seat := range room.Seats {
		if _, paid := out[seat.Player.ID]; !paid {
			out[seat.Player.ID] = strconv.Itoa(-stakeCoins)
		}
	}
	return out
}

// result is the card the lobby shows after a settled hand.
func (a *roomAPI) result(snap *roomSnap) *roomFact {
	delta, ok := snap.Payout[a.me()]
	if !ok {
		return nil
	}
	text := snap.Result
	if text == "" {
		text = "دست تمام شد."
	}
	return &roomFact{
		RoomID: snap.ID,
		Won:    !strings.HasPrefix(delta, "-"),
		Draw:   delta == "0",
		Text:   text,
		Delta:  delta,
		Stake:  snap.Stake,
	}
}

func (a *roomAPI) seatsOf(room *rooms.Room) []string {
	out := make([]string, 0, len(room.Seats))
	for _, seat := range room.Seats {
		out = append(out, seat.Player.ID)
	}
	return out
}

type roomRequest struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Stake string `json:"stake"`
	Code  string `json:"code"`
	Ready bool   `json:"ready"`
	// League names a tier of the ladder; the stake comes from the catalogue rather
	// than from the button, so a client cannot ask for a table at a price the
	// wallet would refuse.
	League string `json:"league"`
}

// post wraps a room action: decode, run, answer with the whole room list, and turn
// a refusal into a 400 that still carries that list so the screen stays honest.
func (a *roomAPI) post(run func(context.Context, roomRequest) (roomView, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<16))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		var req roomRequest
		if len(body) > 0 {
			if err := json.Unmarshal(body, &req); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
		}
		view, err := run(r.Context(), req)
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

// ---------------------------------------------------------------- helpers ---

func roomKind(kind string) string {
	if strings.EqualFold(strings.TrimSpace(kind), rooms.Private) {
		return rooms.Private
	}
	return rooms.Public
}

// tableIDOr turns a room id into the wallet's id for its money.
func tableIDOr(roomID string) string { return "room-" + roomID }

// faRoomErr turns the room layer's refusals into the sentence the lobby shows.
func faRoomErr(err error) error {
	switch {
	case errors.Is(err, rooms.ErrNoRoom):
		return errors.New("این میز را پیدا نکردم")
	case errors.Is(err, rooms.ErrFull):
		return errors.New("میز پر است")
	case errors.Is(err, rooms.ErrNotSeated):
		return errors.New("شما روی این میز ننشسته‌اید")
	case errors.Is(err, rooms.ErrState):
		return errors.New("این میز در وضعیتی نیست که این کار را قبول کند")
	}
	return err
}

func contains(list []string, item string) bool {
	for _, value := range list {
		if value == item {
			return true
		}
	}
	return false
}

// sortByNewest orders the lobby's list: newest first.
func sortByNewest(list []roomSnap) {
	for i := 1; i < len(list); i++ {
		for j := i; j > 0 && list[j].Created > list[j-1].Created; j-- {
			list[j], list[j-1] = list[j-1], list[j]
		}
	}
}

// coinsOf reads a whole number of coins back out of a Decimal.
func coinsOf(value interface{ StringFixed(int) string }) int {
	n, err := strconv.Atoi(value.StringFixed(0))
	if err != nil {
		return 0
	}
	return n
}
