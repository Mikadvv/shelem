# PLAN — «لایو شلم»: production build plan

**Decisions, architecture, and milestone order.** Research backing is in `docs/research/` (01 rules · 02 anti-cheat · 03 video/liveness · 04 Cloudflare · 05 coins/payments · 06 RN-vs-Unity · 07a backend).

---

## 1. The three questions the owner asked, answered

### 1.1 «بین ری‌اکت نیتیو یا یونیتی کدوم؟» → **React Native / Expo. Not Unity.**

| | Expo (RN + react-native-web) | Unity |
|---|---|---|
| Web (our Phase 1) | ✅ first-class, one codebase | ⚠️ WebGL only — heavy, slow cold start |
| **Live video (the headline feature)** | ✅ `livekit-client` on web, `@livekit/react-native` on device, behind one ~80-line adapter | ❌ **Unity's own WebRTC package is deprecated and its docs state "WebGL platform is not supported."** Video would have to be done in HTML/DOM anyway — in a **C#** codebase |
| Code reuse web↔mobile | ~95% | ~0% (UI duplicated for WebGL) |
| Persian RTL | ✅ helper already exists in the reference app | ⚠️ manual TextMeshPro work |
| 2D cards + animation | ✅ transform/opacity, SVG | ✅ but overkill |
| Dev velocity, one dev + AI | ✅ TypeScript everywhere | Dart/C# context switch, editor-driven |

Full audit with versions and sources: [`06-react-native-vs-unity.md`](research/06-react-native-vs-unity.md). Unity is ruled out by a verifiable fact, not a preference: **no supported WebRTC on WebGL**, and live video is a required feature.

### 1.2 Web first, then mobile — and why that is also the *distribution* strategy

Iranian operators **cannot publish on Google Play or the App Store**. The real channels are:

- **Web / PWA** ← our Phase 1, and it works today with no gatekeeper (this is the primary channel, not a stepping stone)
- **Android APK → Cafe Bazaar + Myket** ← Phase 2, from the *same* Expo codebase via `eas build`
- **iOS → PWA** ("Add to Home Screen") — the realistic iOS story

This kills the single worst compliance problem in the original brief: **Apple/Google in-app-purchase rules no longer apply to us**. Detail: [`05-payments-ads-coins.md`](research/05-payments-ads-coins.md) §4.

### 1.3 Backend: reuse the existing Go platform, don't rewrite in Node

The `D:\booby` monorepo contains a mature Go backend that already implements the hardest, most expensive parts of this product:

| Existing module | What we get | Verdict |
|---|---|---|
| `internal/economy` | **Double-entry, append-only ledger** in exact decimals; entries refused unless they balance per asset; balances derived, never stored | **Reuse verbatim** — this is the best code in the repo and the backbone of the coin economy |
| `internal/chain` | `Adapter` interface + **TON** and **Solana** implementations | Reuse; **add a TRON/TRC-20 adapter** for USDT |
| `internal/custody` | key/custody model | Reuse |
| `internal/ads` | mediation plan + **rewarded-ad attempt model** | Reuse (note: it correctly reports **no web ad networks**) |
| `internal/calls` | WebRTC signalling service | Reuse + extend to 4 seats |
| `internal/auth/attestation` | device attestation | Reuse for anti-bot |
| `internal/identity`, `internal/phone` | auth, phone/Google login | Reuse |
| `internal/platform/*` | pg, redis, **NATS bus**, s3, config, crypto, migrate, logging, error envelopes | Reuse |
| `backend/deploy/single-node` | TLS + single-node deploy tooling | Reuse |
| `db/migrations/0001–0020` | full schema incl. wallet/ledger/deposit pipeline | Reuse as the base |
| `apps/ui` | Expo app: theme system, **fa/en i18n with RTL detection**, `textDirection.ts`, platform-ports pattern, common components, PWA manifest + service worker, CI string/mock checks | Reuse the shell + patterns |
| `core` (Rust→WASM) | shared-core pattern | **Do not reuse** — the game engine is server-side Go; no WASM needed |

**Go is not installed system-wide, but a portable toolchain is:** `D:\booby\gotool\go\bin\go.exe` (**go1.27.2**) with a warm module cache. `go build ./...` on the existing backend **succeeds** (verified). Node 24.21 / npm 11.19 are present; Expo `node_modules` are already installed.

**Why not a Node/TS game service** (the "share one engine with the client" argument): it sounds better than it is. In a card game the client only needs *legality* and *rendering*; the authoritative engine, RNG, scoring and hidden state must be server-only anyway. We send `legalActions` with each turn, so **there is exactly one rules implementation** and zero drift. That single implementation lives in Go, next to the ledger and the session state it depends on.

---

## 2. Architecture

```
D:\shelem\
├─ proto/shelem/v1/            # protobuf contract (copied buf pipeline from booby)
├─ backend/                    # Go module — copied from booby + new packages
│   ├─ internal/game/          #   NEW: pure deterministic Shelem engine (no I/O)
│   ├─ internal/room/          #   NEW: room actor, turns, server timers, autoplay
│   ├─ internal/match/         #   NEW: lobby, seats, rotating partners, escrow
│   ├─ internal/shelemsec/     #   NEW: anti-cheat — pairing history, IP/device clustering, review
│   ├─ internal/economy/       #   REUSED: double-entry ledger (add SHELEM_COIN asset)
│   ├─ internal/chain/         #   REUSED + NEW tron adapter (USDT TRC-20)
│   ├─ internal/custody/       #   REUSED
│   ├─ internal/ads/           #   REUSED: rewarded-ad attempts + mediation
│   ├─ internal/calls/         #   REUSED: WebRTC signalling (extended to 4)
│   ├─ internal/auth/…         #   REUSED: attestation, identity, phone
│   ├─ internal/platform/…     #   REUSED: pg, redis, bus, s3, config, migrate
│   └─ cmd/api, cmd/worker     #   REUSED entrypoints + new game loop
├─ apps/ui/                    # Expo universal app (web → PWA, Android → APK)
│   ├─ src/screens/table/      #   NEW: the game table (cards, auction, trick, kitty)
│   ├─ src/screens/lobby/      #   NEW: rooms, tiers, matchmaking
│   ├─ src/components/cards/   #   NEW: SVG card faces, fan, flip, deal animation
│   ├─ src/components/video/   #   NEW: seat video tiles (web/native leaves)
│   ├─ src/core/               #   REUSED patterns: platform ports, textDirection, i18n
│   └─ src/theme/              #   REUSED, re-skinned
├─ assets/                     # generated art (Cloudflare) + SVG card faces
├─ tools/                      # asset generator, 100k-game simulation harness
└─ docs/                       # research + this plan
```

**Principles**

1. **One rules implementation, server-side.** `internal/game` is pure and deterministic: state + action → state + events. No network, no clock, no RNG except an injected seeded source. It is the only place rules live.
2. **One serialisation path.** `game.ViewFor(state, seat)` is the only function that builds a wire message. Constant-shape messages. Nothing else may serialise state (doc 07a §1).
3. **Server-authoritative everything.** Timers, legality, RNG, scoring, escrow. The client renders and requests.
4. **Contract-first.** protobuf → generated Go and TS types; the client can't drift from the server.
5. **Ports for platform differences.** Web/native leaves (`.web.tsx`) only where truly needed: the `<video>` element and, if required, high-end motion. Everything else is one component tree.

---

## 3. Anti-cheat: the four decisions that actually stop the owner's problem

Ranked by effectiveness against *"two friends on a phone call"* (full reasoning: [`02-anticheat-collusion.md`](research/02-anticheat-collusion.md)):

1. **Rotating partners (شلم شرکتی) as the default in every coin/ranked table.** They cannot choose to be partners, so the cheat they want is structurally unavailable. A beloved mode *and* the strongest control we have.
2. **Camera is the avatar, enforced.** No static-image fallback in-hand; camera off > 10 s → seat blinded; > 45 s → kicked, stake forfeit. Plus **randomised gesture-liveness challenges** every 2–6 min with a ≤10 s window — because camera without liveness is defeated by a photo.
3. **Hard server clocks.** 15 s bid / 20 s play, deterministic auto-play, visible identical countdown. Collusion needs *time*; we don't give it.
4. **No free-text chat during a hand.** Fixed quick-chat catalogue (rate-limited) + curated emotes only. No DMs, no voice, no player notes.

Supporting: seat aliases in coin rooms, commit–reveal shuffle (proves the deal was fair to *players* and to *us*), IP/device same-table clustering as a review signal, append-only action log + admin replay console.

---

## 4. Milestones

Each milestone ends in something runnable and testable.

**M0 — Skeleton (hours).** Bootstrap `D:\shelem` from `D:\booby` (copy `backend`, `proto`, `apps/ui` shell, exclude `node_modules`/`.git`/`target`/`dist`). Rename the Go module. Verify: `go build ./...` clean, `expo export --platform web` produces a bundle, `/healthz` responds, migrations apply to a local Postgres.
*Exit test: one command brings the stack up; the web app loads and calls the API.*

**M1 — The engine (the heart).** `internal/game` implementing doc 01 exactly: deal 12+4, point auction (min 100, step 5, asc), slam calls, kitty swap + 4-card bank, trump-by-first-card, follow-suit, trick resolution, 165-point scoring, settlement. Property tests (conservation, follow-suit, bid monotonicity, slam gating), the **golden three-round fixture** from doc 01 §7, and a **100k-game simulation** proving the score distribution and `declarer + opponents = 165` always.
*Exit test: engine passes all fixtures; simulation reports clean at 100k games.*

**Status.** Done and green: the deck, the 165-point table, tricks, follow-suit, bid/slam
validation, settlement, the **whole state machine** (auction → kitty discard → 13 tricks →
scoring) and three heuristic bots in `bot.go` — **32 tests passing**. On top of it sits a
playable dev table, `backend/cmd/play` (one Go binary, one embedded `table.html`, no database),
whose felt is copied from the shipping Persian app so the phone layout is settled before the
Expo client is written. Open: seeded/commit-reveal shuffle, per-seat projection, 100k-game
simulation.

**M2 — Rooms & realtime.** WebSocket (protobuf frames), one room actor per room, server timers, snapshot resync on reconnect, idempotency keys, 4 human seats end-to-end, buy-in escrow via the ledger.
*Exit test: four headless clients play a full match; a client killed mid-hand reconnects and resyncs correctly.*

**M3 — The table UI.** SVG card faces, deal/flip/fan animations, auction panel («در انتظار تعهد امتیاز...», bid bubble «۱۰۰ امتیاز»), trump indicator with red/blue dots, kitty swap, trick area, scoring board, RTL Persian with Vazirmatn.
*Exit test: a real human plays a full match on a phone browser against three bots.*
*Already settled in the dev harness (see `docs/screens/harness-play.png` and `harness-bid.png`):
seat map, hand fan, HUD, bid sheet. M3 re-implements that layout in Expo, not redesigns it.*

**M4 — Anti-cheat v1.** Rotating partners, seat aliases, quick-chat only, commit–reveal, camera gate + liveness challenge, blind/kick enforcement, report flow, action-log replay.
*Exit test: turning the camera off mid-hand blinds then kicks, and the event is reviewable.*

**M5 — Economy.** Coins, packs, rake, ledger postings for buy-in/settle/refund, **TRON TRC-20 deposit watcher**, admin console (users, ledger, unmatched deposits, flagged tables, manual credit).
*Exit test: a testnet USDT deposit credits coins exactly once; a replayed tx hash is a no-op.*

**M6 — Bots.** Heuristic bot (fills empty seats instantly, plays legal + sensible) → Monte-Carlo determinisation for a strong solo mode. Variable think time, configurable mistake rate, bot games unranked.
*Exit test: bot beats a random player >95%; a simulation of bot-only tables shows no pathological loops.*

**M7 — Production.** Deploy (Go + Postgres + Redis on a VPS; assets + AI on Cloudflare), observability, review tooling, the published policies (rules / fair play / camera / privacy / responsible play), Android APK for Cafe Bazaar/Myket.

---

## 5. Assets

- **Card faces: hand-written SVG.** 52 cards + back — crisp at any size, ~2 KB each, themeable, zero quota. Never generate these.
- **Everything else: Cloudflare Workers AI, `schnell` only** (~58 neurons/image → **~172/day**). Route calls through **AI Gateway** for caching (repeat prompts → 0 neurons). Manifest-driven generator with a 9,000-neuron/day budget guard. Details: [`04-cloudflare-stack.md`](research/04-cloudflare-stack.md).
- **Hard rule: no Persian text inside generated images** — all six models render convincing but meaningless lettering. Text is rendered in the app.
- Generated art is cropped/compressed with `sharp` (already installed) and **committed to the repo**, so builds never depend on the quota.

---

## 5.5 Decisions the owner has made since this plan was written

**A. Coins are traded on an in-game market and are withdrawable.** This supersedes the
"no cash-out" posture in `05-payments-ads-coins.md` §1.5. It makes the product a custodial
virtual-asset service with a peer-to-peer order book attached to a wagering game. The full
design — ledger accounts, order-book model, withdrawal pipeline, solvency and reserves, the new
cheat surface, and the jurisdictional reality of a Canadian host — is in
**`09-market-and-withdrawals.md`**. Build order there puts **safe withdrawals before the order
book**, because a market without a safe exit is theatre while a safe exit without a market is
still a working product.

**B. Hosting: local now, a Canadian server later.** Everything runs on this machine today via
`tools/dev-up.ps1`. Nothing is deployed yet, and no code should assume Cloudflare or any
specific host.

**C. The table must copy سلطان شلم exactly — down to the details.** The owner's layout
rulings, all now implemented in `backend/cmd/play/table.html`:

- No promo/ad strip on the felt (that banner belongs to the lobby, not to a hand). Only the pause control up top.
- During a hand the felt holds nothing but the carpet, the four seats, the played trick, the HUD and my own hand.
- Seats: partner **top right**, left opponent **a little above centre on the left**, right opponent **a little below centre on the right**, me at the bottom.
- Per player: portrait, name ribbon (`راست` / `یار` / `چپ` / `شما`) and one small number — **tricks taken this hand**, not cards left. No panels, no media icons, no level dots.
- Team scores sit **beside the trump shield**: ours between `پیشنهاد دست` and `حکم`, theirs between `حکم` and `شرط پیروزی بازی`.
- Numbers that can go negative are `<bdi>`-isolated, so `−۵۵` never renders as `۵۵-`.
- Nothing overlaps and the middle of the screen stays clear.
- Each score pill carries its own team label underneath (`شما` / `حریف`), like the two ovals carry theirs.
- The carpet is wallpaper, not the subject: dimmed and vignetted so white cards, gold chrome and portraits read at a glance.
- The bid sheet goes away the moment I say something (تایید / پاس / شلم) and only comes back when the position changes — i.e. when an opponent outbids me. A rejected call keeps it on screen with the reason.
- **شلم is a call, not a number.** Pressing it fills the bid box with the whole pot (`maxBid`: **۱۶۵** without jokers, **۲۰۰** with) and tags it; it stays locked until the hand has been bid to ۱۶۰, and تایید then sends the slam. The scoring table still settles a slam at ±330 (شلم بسته ±660) — see doc 01 §4.
- The three bot seats are **paced** (`-think`, roughly 1–2 s per decision, jittered): three seats answering in the same frame is the tell that nobody is really there.
- **A finished trick is shown, not swallowed.** The engine clears the table the moment the fourth card lands, so the felt holds those four cards for a beat and then flies them (shrinking) into the winner's face-down pile. The collected cards live in their own layer *under* the live trick, so a card played during the collect is never hidden — that bug («یک بار برگ نفر اول را نشان نداد») came from a stale felt, and the cause was a `ReferenceError` killing the trick painter.
- **Every player's won tricks are a face-down pile on their own side of the felt**, with that player's own count on their badge (the two partners' piles add up to their team's tricks). The engine counts tricks per team; the harness keeps the per-seat tally for the felt.
- **The menu is a drawer** that slides in from the right (like the shipping app's ☰): ادامهٔ بازی، قوانین و راهنما، تنظیمات میز، گزارش دست، دست بعد، خروج از میز — one level deep, sub-views swap the row list.

**D. The home screen (صفحهٔ هوم) is the product's front door,** and the owner has named its
sections: buy coins **with USDT (تتر)**, withdraw USDT, in-app transfer of both coins and
USDT, a **market** to trade coins, and a **premium** area where coins are earned by
**referral**, **watching ads** and the **lucky wheel (گردونهٔ شانس)** — plus the three game
entry points (بازی آنلاین / بازی آفلاین / ادامهٔ بازی قبلی) and the bottom nav. The
economy behind it is M5 (`docs/research/09-market-and-withdrawals.md`).

**Built in the harness** (`backend/cmd/play/home.html` + `walletapi.go`, over
`backend/internal/wallet`), because the flows are the part that has to be right and a
screen is the cheapest way to exercise them:

- One page, two screens. The lobby is injected into the felt at a marker, so `-live`
  serves both and the drawer's **صفحهٔ خانه** returns to it.
- **The money is simulated; the rules are not.** `internal/wallet` posts everything
  through `internal/economy`: balances are sums of postings, escrow is a posting (a
  resting order's coins really leave the account), the payout account holds what is
  owed, fees go to the fee account, and `Consolidated()` must be zero per asset after
  every flow. No chain, no custody, no float — `economy.Decimal` only.
- The caps are the design, not a detail: one spin a day, ۵ ads a day, a referral code
  claims once and must be shaped like a real code (`SH` + ۵ digits), withdrawals have a
  minimum, a flat fee and a **daily velocity cap** checked *before* the balance, and an
  invite to yourself is refused.
- Refusals are rules: HTTP 400 with the state attached, and one short Persian sentence
  (`cmd/play/fatext.go`) — the ledger stays English and strict, the screen stays Persian.
- The lobby's middle holds **امروز** (the three capped faucets, each with its own button)
  and a three-cell balance strip (سکه / تتر / در راه — what a pending withdrawal owes),
  so nothing important is hidden behind a tap.
- Still M5's to do: the TRC-20 watcher, a real chain adapter and custody, reserves and
  solvency reporting, and KYC/limits for the hosted deployment.

**E. Sign-in, tables and stakes — the owner's newest ruling** («همه رو به علاوه ورود با
جیمیل و ساخت آیدی یونیک و بازی خصوصی با دوستان و بازی غیرخصوصی که همان آنلاینه ولی هردو
آنلاین هستن. برای شروع بازی سکه کم میشه که بعد از برد بین برندهها تقسیم خواهد شد»).

Three things the product now is, that it was not before:

1. **A player has an identity.** Google (جیمیل) sign-in, and a **unique ID** created once:
   the handle a friend can be invited by, the name on the pot, and the account the ledger
   balances hang off. Nothing else may key a player.
2. **Play is online, in two shapes.** Public matchmaking (بازی آنلاین) and private tables
   with an invite code (بازی خصوصی با دوستان) — the same room, the same seats, the same
   pot; only the way in differs. Both are real online rooms: a seat is a connection, not a
   bot, and the room survives a disconnect.
3. **Every table is staked.** Coins are taken from every seat when the hand starts and the
   pot is paid to the winners when it ends — through the ledger, with the rake, the
   refunds and the forfeits as measured rules (see the README's staked-tables table for the
   rule set this build enforces).

**Built so far** (`backend/internal/wallet/stake.go`, `backend/cmd/play/rooms.go`, the
lobby's «میزهای شلم» panel):

- The stake, the pot and the payout are ledger entries, and the pot is a balance in the
  `stake_pool` account — so a table that closes with money still in it fails
  `Consolidated()` rather than keeping the coins. The invariant caught a real bug the
  first time it ran: the stake pool was missing from the consolidation list.
- Rooms: public matchmaking, private codes, one table per player, seats freed by
  settlement, the payout split with its residue rule, the draw refund, and the forfeit.
- One stake is one hand; the three-hand match with «شرط پیروزی» is M2's, where the stake
  becomes a match stake.

**Still to do, in this order:** the realtime layer (WebSocket, timers, reconnect,
the room as a live object rather than POSTs); the stake becoming a *match* stake
when the match layer lands; the Joker ruleset (۵۴ cards, max bid ۲۰۰); and the Expo
client.

**Identity is built** (`backend/internal/players`, `backend/cmd/play/identity.go`):

- Sign-in is Google, verified properly: RS256 pinned, the signature checked
  against Google's JWKS, and issuer/audience/expiry/email-verified all checked —
  with tests that forge a token, borrow another app's audience, expire one and
  drop the verification claim, and expect a refusal each time.
- The account id is `sha256("google:"+sub)` truncated, so the same Google account
  is the same ledger account across restarts and cannot be guessed from an email.
- The **unique handle** (آیدی) is the product's name for a person: claimed once,
  unique case-insensitively, latin+digits+underscore, reserved words refused, and
  changed at most once a week. A transfer to `@handle` resolves through the same
  index; an unknown `@handle` is an error, never a passthrough.
- A sign-in **claims the guest account's balance** with an ordinary transfer, so
  the lobby stays usable before sign-in without stranding anybody's coins.
- The harness opens the development door only when `SHELEM_GOOGLE_CLIENT_ID` is
  unset, and labels every player it makes `google-dev`.
- Still to do: the token in the *content* of requests (today the harness has one
  session per process), Postgres for the player register, and the profile screen
  (avatar upload, sign out).

**The realtime layer is built** (`backend/internal/rooms`, `backend/cmd/play/ws.go`),
and the lobby was reshaped around it at the owner's request («از باتن شیت پایین استفاده
کن و چند تب درست کن … وسطی هم بشه صفحه شروع بازی پنج تا دکمه بذار»):

- A room is a live object: seats belong to connections, the engine runs server-side
  per room, and each seat is sent its own projection — its hand and its legal cards,
  and only counts for everybody else. Eleven tests cover it, including a whole hand
  over four seats and the leak check.
- The clock is driven from outside (a 200 ms tick in the harness, a fake clock in the
  tests), so bots, turn timeouts, the self-filling of an empty public table and the
  reconnect grace are all deterministic and testable.
- The deal hook is where the entry fee is taken, so the money follows the cards
  whichever way the table filled.
- The lobby page is the game-start screen (five buttons); everything else is a tab in
  the bottom sheet.
- Still to do here: the felt should draw more of the online table (whose turn, the
  clock, who has dropped), spectators, quick-chat, and three-hand matches with the
  match stake — the honest next step is the Expo client (M3), which is the shipping
  surface and the reason this layer is transport-agnostic.

One thing the owner must decide, because it is law rather than code: coins that can be
bought with USDT *and* won from other players make this a custodial, wagering product
(doc 09 §2 already says so). A staked table is a game of chance with a house rake in most
jurisdictions' eyes; the Canadian host, the KYC threshold and the withdrawal policy all
have to be settled before this is public.

---

## 5.6 Running it locally

```powershell
.\tools\dev-up.ps1          # builds + starts postgres, S3, NATS, api, worker
.\tools\dev-down.ps1        # stops them, keeps state
.\tools\dev-up.ps1 -Reset   # wipes state and starts clean
```

| Service | Where |
|---|---|
| API (Connect-RPC) | http://127.0.0.1:8080 — `/healthz` `/readyz` `/metrics` |
| Admin | http://127.0.0.1:8090 |
| PostgreSQL 18 | `postgres://booby:booby@127.0.0.1:5432/booby` (data in `.devdata/pg`) |
| Object store (S3) | http://127.0.0.1:8333, bucket `booby-media` |
| NATS + JetStream | nats://127.0.0.1:4222 |

All 20 migrations apply cleanly and the money schema is live
(`wallet_accounts`, `ledger_entries`, `ledger_postings`, `wallet_quotes`, `deposit_addresses`,
`chain_deposits`, `withdrawal_sends`). There is **no `psql`** in the embedded distribution, so
`backend/cmd/sql` is the ad-hoc query tool (read-only unless `-write`):

```powershell
go run ./cmd/sql "select count(*) from ledger_postings"
```

Redis is intentionally absent: the API treats it as optional (per-node rate limits, single-node
fanout) and says so in `/readyz`. Note that SeaweedFS takes **port 8081**, which is Expo's
default web dev port — use 8091 for the web build.

---

## 6. What I need from the owner

Blocking (pick one each, defaults marked):

1. **Ruleset** — I have implemented doc 01 §15's recommendations: no joker, 165-point game, `max(collected, bid)` on success, no repeat-bids, discards revealed at scoring, شلم + شلم بسته in v1, تاپ شلم/کُنس in v1.1. **Confirm or veto.**
2. **Camera enforcement thresholds** — blind at 10 s, kick + forfeit at 45 s. **Confirm** (these are the numbers that make the camera real).
3. **Private rooms** — my plan: invite codes only for **unranked** rooms; coins only in matched public rooms with rotating partners. This is what stops "4 friends team up". **Confirm.**
4. **Video provider** — Cloudflare Realtime SFU (cheap, no ops, `$0.05/GB`, 1 TB free) **or** self-hosted LiveKit on a VPS (needs a VPS, 10–40× cheaper at scale). Default: **start on Cloudflare SFU, keep the adapter swappable.**
5. **KYC before withdrawal** — the market and withdrawals are being built, but **whether a user must verify identity before their first payout is a product decision with legal weight**. Default: **yes, tiered** (anonymous to play, verified to withdraw). Say if you want it otherwise.
6. **Canada host + legal entity** — a Canadian server serving Iranian users puts the operator inside Canadian gambling/MSB law. Not an engineering decision; needs a lawyer, and it gates turning withdrawals on for real money.

Non-blocking, decided by me unless you object: Expo over Unity; Go backend reuse over a Node rewrite; one coin currency; TRC-20 USDT via our own watcher; SVG card faces; rotating partners as default; withdrawing before the market goes live.