# Tjoker — Agent & Developer Handover

Last updated: 2026-12-27
App display name: **شاه شلم لایو** (`com.shahshelem.live`)

> **Brand rule:** Always use **شاه** (never «سلطان»). Verified zero occurrences in `src/` and `server.ts`.

---

## 1. Repository Layout

| Path | Purpose | Status |
| :--- | :--- | :--- |
| `src/` | React 19 + Vite + Tailwind v4 web/WebView client (`AppShell`, `HomeScreen`, `TablesScreen`, `MatchmakingScreen`, `GameTableScreen`, `LeaguesScreen`, `MarketScreen`, `FriendsScreen`, `RewardsScreen`, `ProfileScreen`, modals & assets) | Complete & verified (`vite build` + `tsc --noEmit` green) |
| `server.ts` | Full-featured Node/Express dev & preview server (also mounts Vite middleware) | Complete prototype with all 33 API routes |
| `server/proBotEngine.ts` | Server-side bot bidding, kitty discard & card play engine | Complete |
| `go-backend/` | Production Go + PostgreSQL API (`cmd/server/main.go`, `migrations/001_shelem_schema.sql`, `Dockerfile`, `.env.example`) | Core routes implemented; see Parity Gaps below |
| `wallet-service/` | Standalone custodial USDT (BEP-20) double-entry ledger & HD wallet (`xpub`-only BIP-32/44, isolated Signer interface, multi-RPC quorum watcher, sweeper, withdrawal velocity policy) | Scaffolded & documented in `wallet-service/README.md` |
| `rust-core/` | Rust core library for Android NDK (`cargo-ndk`) | Present (`Cargo.toml`, `src/lib.rs`) |
| `mobile-rn/` | React Native `0.78` Android wrapper (`react-native-webview`) with `src/config/env.ts` & `src/native/ShelemCore.ts` | Source skeleton ready; needs Gradle wrapper & Android SDK locally to build APK/AAB |
| `deploy/` | VPS setup scripts (`DEPLOY_FA.md`, `setup-server.sh`, `shelem-api.service`) | Ready for Ubuntu/Debian VPS |

---

## 2. Completed Features & UI Decisions (Verified)

1. **Header Geometry & Level Star (`src/index.css`, `src/components/AppShell.tsx`)**
   - `.hwho` uses `z-index: 6` (below `.h-medal` avatar at `z-index: 7`, above `.htop` at `z-index: 5`).
   - `.hw-lv` is positioned at `left: calc(var(--W) * -0.11); top: calc(var(--Y) * 0.062); width: calc(var(--W) * 0.245); align-items: flex-end;` so the XP bar keeps its longer length, sits lower, and tucks cleanly under the profile avatar frame.
   - `.h-lv` renders a **metallic silver star** with centered level number by default. A **gold star** tier is already wired via `GOLD_LEVEL_STAR_THRESHOLD = 50` (`data-star-tier="gold"`), ready for high-level players later.
2. **Full-Page Rewards & Gifts Fragment (`src/components/RewardsScreen.tsx`)**
   - Converted from `RewardsModal` into the dedicated `REWARDS` tab (tab 5 in `AppShell`).
   - Highlights the **2-stage referral system**: **50 coins immediate (`INSTALL`) + 100 coins on Level 1 (`VERIFY_LEVEL_1`) = 150 total**, verified vs pending breakdown, ratio bar, «رفیق باوفا» 25-referral medal progress (1,000-coin bonus), invite link copy, daily gift card, lucky wheel card, and watch-ad reward card with Market fallback.
   - Shared `handleReferralStage` and `handleWatchAdReward` callbacks extracted inside `src/App.tsx` (also reused by `ReferralModal` and `MarketScreen`).
3. **Server-Driven UI (SDUI) Fragments**
   - **Market (`GET /api/market/config` + `src/components/MarketScreen.tsx`)**: Server controls title, subtitle, theme, default tab, banner, ordered/toggleable sections (`banner`, `coin_packs`, `ar_preview`, `eyewear`, `card_backs`), coin packs, eyewear skins (with optional `badge`), and `adRewardCoins` (currently `15`). Keeps P2P order book, live AR camera eyewear preview, card backs, and ad rewards intact.
   - **Leagues (`GET /api/leagues/config?period=...` + `src/components/LeaguesScreen.tsx`)**: Weekly (`50 ₮`), monthly (`100 ₮`), seasonal (`200 ₮`) top lobby banners route straight into the SDUI Leagues fragment, announcing real prize leagues start after **10,000 installs**.
4. **Progression & Economy Rules**
   - **1,000 coins = 1 USDT**, default display rate `1 USDT = 300,000 Toman` (served via `/api/pricing/rate`).
   - **Tables**: `5`, `15`, `50`, `100` coins, plus VIP USDT table (`1 ₮` entry, `4 ₮` prize, zero fee). Custom private/public tables grant `0` XP/league points; official default tables grant `1/3` up to `5/15` (loss/win).
   - **Levels**: Level 1 = `100` XP, each next level `+10%` floored (`100`, `110`, `121`, ...). Server-authoritative.
   - **Daily Gift**: Days 1–5 (`5`), 6–10 (`15`), 11–14 (`50`), Day 15 (`100`), requires playing that day; missing a day resets streak.
   - **Lucky Wheel**: `5`, `10`, `20`, `30`, `50` coins, `1 ₮`, 3-day VIP, 7-day skin; extra spin via ad.
   - **Ad Reward**: `15` coins per ad.
5. **Gameplay, Replay & Spectator**
   - `MatchReplayModal.tsx`: Full-screen real table via portal, **all 4 players' cards face-up**, bottom `.replay-tray` replacing `.chattray` (`دست قبل`, `برگ قبل`, `پخش/توقف`, `برگ بعد`, `دست بعد`).
   - `LiveSpectatorTable` inside `GameTableScreen.tsx`: Pure full-screen live view via portal with **only the top back button** (no bottom bar, no badges/refresh button); silent 5s polling in `FriendsScreen.tsx`.
   - `MatchmakingScreen.tsx`: Auto-launches into game after ready check & pot collection.
   - 7 clickable honors (`HonorDetailModal.tsx`) in `ProfileScreen.tsx` & `UserProfileModal.tsx`.
   - QR code + copy on wallet deposit address (`QrCodeBox.tsx`).
6. **Build Verification (Last Run)**
   - `npm run build` (`vite build`): **PASS**
   - `npm run lint` (`tsc --noEmit`): **PASS**
   - Smoke tests: `GET /` → `200`, `GET /api/market/config` → `200` (`schemaVersion: 1.0.0`, `5` sections, `4` packs, `5` skins, `adRewardCoins: 15`).

---

## 3. Go Backend Parity Gaps & Next Engineering Tasks

`go-backend/cmd/server/main.go` currently implements:
- `GET /healthz`
- `POST|GET /api/auth/session`, `POST /api/auth/logout`, `POST /api/auth/google` (deferred flag)
- `GET /api/wallet/summary`, `GET /api/pricing/rate`
- `POST /api/ads/reward` (deferred flag)
- `POST /api/matches/settle`
- `GET /api/leagues/config`, `GET /api/market/config`
- `GET /api/tables/public`, `POST /api/tables/create`

Still to port from `server.ts` → `go-backend` when moving fully off the Node prototype:
1. Wallet & P2P: `/api/wallet/transactions`, `/api/wallet/transfer`, `/api/wallet/exchange`, `/api/wallet/fiat-checkout`, `/api/wallet/crypto-deposit`, `/api/p2p/orders*`, `/api/market/buy-skin`.
2. Rewards, Referrals & Leagues: `/api/rewards/claim`, `/api/referrals/stage` (`50`/`100`), `/api/leagues/claim-reward`.
3. Match Escrow & Social: `/api/matches/escrow-enter`, `/api/tables/join`, `/api/contacts/match`, `/api/cheat-reports`, `/api/user/privacy`, `/api/friends/:handle/live`.
4. Bot engine endpoints (`/api/bot/bid`, `/api/bot/kitty-discard`, `/api/bot/play-card`) — either port from `server/proBotEngine.ts` or execute via `rust-core` / dedicated worker.
5. **External Accounts & Launch Wiring** (deferred until sister's Canada Google Play / Cloud Console / AppLovin MAX accounts are created):
   - Set `ENABLE_GOOGLE_AUTH=true` + `GOOGLE_WEB_CLIENT_ID` in `/etc/shelem/shelem-api.env` and `mobile-rn/src/config/env.ts`; verify Google ID tokens server-side.
   - Set `ENABLE_APPLOVIN_ADS=true` + `APPLOVIN_REWARDED_AD_UNIT_ID`; integrate AppLovin MAX SDK + S2S callback validation before crediting `15` coins.
   - Connect real **USDT (BEP-20)** watcher/signer (`wallet-service/`) using `xpub`-only derivation, isolated Signer (never store raw private keys/mnemonics on API/DB hosts), and multi-RPC quorum.
   - Connect payment gateway (PSP / crypto gateway) for fiat coin checkout with server-side verification callback.
   - Note: Google Play Console & Google Cloud/Firebase ownership can be transferred/shared with another email later, **but keep `com.shahshelem.live` package name fixed from day one**.

---

## 4. Actions Required on Developer Machine (Not Possible Inside This Sandbox)

This container has **no `.git` repo / GitHub credentials** and **no Java / Android SDK / Gradle / NDK installed**. Run these steps locally:

### A. Push to GitHub
```bash
git init
git add .
git commit -m "feat: full-page rewards, SDUI market, silver level star, XP bar placement, handover"
git branch -M main
git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git
git push -u origin main
```

### B. Deploy Go + PostgreSQL Backend to VPS
Never paste SSH private keys into chat. Follow `deploy/DEPLOY_FA.md`:
```bash
scp -P <PORT> -r go-backend wallet-service deploy <USER>@<YOUR_SERVER_IP>:/tmp/shelem-deploy
ssh -p <PORT> <USER>@<YOUR_SERVER_IP>
cd /tmp/shelem-deploy
sudo bash deploy/setup-server.sh
# Fill DATABASE_URL inside /etc/shelem/shelem-api.env, then re-run setup-server.sh
curl http://127.0.0.1:8080/healthz
```

### C. Build Android APK (Test Build)
Prerequisites on local machine: JDK 17, Android SDK (API 35), Android NDK, Rust + `cargo-ndk`.
1. Replace `YOUR_SERVER_IP` with your VPS IPv4 in:
   - `mobile-rn/src/config/env.ts`
   - `mobile-rn/android/app/src/main/res/xml/network_security_config.xml`
   *(Switch back to HTTPS & `cleartextTrafficPermitted="false"` once a domain + TLS certificate is set up.)*
2. Generate Gradle wrapper / Android project files if missing inside `mobile-rn/android/`, then:
```bash
# Build Rust native core (.so libs)
cargo install cargo-ndk
rustup target add aarch64-linux-android armv7-linux-androideabi
cd mobile-rn
npm install
npm run build:rust

# Build APK (or AAB for Google Play)
npm run build:apk
# Output: mobile-rn/android/app/build/outputs/apk/release/app-release.apk
```

---

## 5. Deployment & Android shell (2026-12-20, by agent)

**Live deployment (working, full 33-route API + built web UI):**
- Host: `ubuntu@40.233.70.119` (SSH port 35757, key `C:\Users\atiye\ssh new\ssh-key-2026-10-05.key`, passwordless sudo, Ubuntu 22.04).
- App dir: `/opt/shelem` (user `shelem`), Node 24 at `/usr/local/bin/node` (under `/opt/node`), run with `tsx` (`/opt/shelem/node_modules/.bin/tsx server.ts`).
- systemd: `shelem-web.service` (NODE_ENV=production, PORT=8100) -> `http://127.0.0.1:8100`.
- Data: JSON ledger at `/opt/shelem/.data/shelem-ledger.json` (`loadDb/saveDb` in server.ts).
- Caddy (automatic HTTPS, reverse proxy to 127.0.0.1:8100):
  - `shelem.ccmaker.ir` (needs DNS A record `shelem.ccmaker.ir -> 40.233.70.119`)
  - `https://hr.seshen.ir:8098` (fallback while DNS is missing; needs TCP 8098 open in the Oracle security list)
  - `shelem.40-233-70-119.sslip.io` (works from the server; sslip.io times out from Iranian networks)
- Why Node, not go-backend: `go-backend` implements only ~10 of the 33 routes the web client calls (see Parity Gaps in section 3); `server.ts` has all 33 and JSON persistence. PostgreSQL + Go service can be enabled once parity is ported.
- Rebuild: on the server `cd /opt/shelem && npm run build` then `sudo systemctl restart shelem-web`.
- Ops: SSH from Iran is flaky — retry, and upload small files with `ssh ... "cat > file" < file` (scp resets). Server ports 8080 (booby-api) and 8099 (hrmsd) are taken; shelem uses 8100 internally.

**Android APK (WebView shell, package `com.shelem.live`):**
- Source: `android/` (Gradle 8.11.1, AGP 8.7.3, compileSdk 35, buildTools 35.0.0, minSdk 24, Java 17).
- `android/app/src/main/java/com/shelem/live/MainActivity.java` — WebView + `onPermissionRequest` (camera/mic grant) + runtime permissions (CAMERA, RECORD_AUDIO, READ_CONTACTS) + file chooser + back handling.
- `android/app/src/main/java/com/shelem/live/WebAppBridge.java` — JS bridge `window.ShelemNative`: `getContacts()` (READ_CONTACTS), `saveBase64ToDownloads()`, `openExternal()`, `vibrate()`, `getPlatform()`.
- Manifest permissions: INTERNET, CAMERA, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, READ_CONTACTS, READ_EXTERNAL_STORAGE (<=32), WRITE_EXTERNAL_STORAGE (<=28), READ_MEDIA_IMAGES/VIDEO, VIBRATE.
- App URL baked as `BuildConfig.APP_URL` (default `https://shelem.ccmaker.ir`); override `-PshelemAppUrl=...`.
- Release signing: `android/keystore.jks` + `android/keystore.properties` (kept OUT of git; `.gitignore` covers `*.jks`, `keystore.properties`). Back the keystore up — losing it means a new signature for future updates.
- Build (on the build server): `ANDROID_HOME=/opt/android-sdk JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 /opt/gradle-8.11.1/bin/gradle assembleRelease` in `/opt/shelem/android`.
- Output APK: `/opt/shelem/android/app/build/outputs/apk/release/app-release.apk`; published at `https://<app host>/download/app-release.apk` (copied to `dist/download/`).
- `mobile-rn/` (React Native wrapper) is kept as the RN path; its `env.ts`/`app.json` now also use `com.shelem.live` and `https://shelem.ccmaker.ir`.

**Camera & ports:**
- The app has NO WebRTC/peer video (no RTCPeerConnection anywhere). Cameras are local `getUserMedia` (self preview + MediaPipe AR face filters). No extra camera ports are needed.
- `getUserMedia` needs a secure context -> the app MUST be served over HTTPS (Caddy + Let's Encrypt handles it). TCP 80/443 are already open.
- If WebRTC live video between players is added later: the box already runs coturn (STUN/TURN 3478 UDP/TCP, 5349 TLS) — reuse those.

**Contacts -> friends:**
- Web: `src/utils/contactsService.ts` reads contacts from the Android bridge (`window.ShelemNative.getContacts()`), falls back to `navigator.contacts.select` in browsers; then `POST /api/contacts/match` (implemented in server.ts AND go-backend) -> `isRegistered`, `userHandle`, `userLevel`.
- `src/components/FriendsScreen.tsx` auto-syncs native contacts on mount and shows registered contacts in the "مخاطبین گوشی" tab plus a suggested-friends block in the "دوستان" tab.
- Server matching normalizes Iranian numbers (+98 / 0098 -> 0...) against `users.phone` (phone is captured at session creation; users without a phone cannot be matched).

### Live camera/voice (WebRTC) and final URL — 2026-12-20
- Final URL: `https://shelem.ccmaker.ir` (Caddy site added; DNS A record -> 40.233.70.119). The earlier `shelem.seshen.ir` / `:8098` / sslip.io names were removed.
- `src/utils/rtcRoom.ts` (`useRtcRoom`): mesh WebRTC up to 4 peers; deterministic initiator (smaller peerId offers).
- `GameTableScreen.tsx` joins the room `tier.id` once the local camera stream is live; remote peers' streams render in the opponent seats with audio.
- Server (`server.ts`): `/api/rtc/ice` (ephemeral coturn REST credentials), `/api/rtc/join|signal|poll|leave` (long-poll signaling, 12 s). Verified end-to-end with a 2-peer smoke test.
- TURN: coturn on the box (3478 UDP/TCP, 5349 TLS `turns:turn.ccmaker.ir:5349`, relay UDP 49160-49200). Env on `shelem-web`: `TURN_SECRET`, `TURN_HOST=shelem.ccmaker.ir`, `TURN_TLS_HOST=turn.ccmaker.ir`, `TURN_PUBLIC_IP=40.233.70.119`.
- Ports to keep open on the Oracle security list: UDP/TCP 3478, TCP 5349, UDP 49160-49200, TCP 80/443 (web).
- For two devices to meet: both enter a table with the same room id (same official tier id, or the same private invite code).
- APK: `https://shelem.ccmaker.ir/download/app-release.apk` (also `D:\shelem-live\app-release.apk`, 76 KB). Built on the laptop, NOT the server (the server has 1 GB RAM; the JDK/SDK/Gradle installed there for the first attempt were removed).
- Build toolchain on the laptop: JDK 17 (`C:\Program Files\Android\Android Studio\jbr`), SDK `C:\Android\Sdk` (platforms;android-35, build-tools;35.0.0), Gradle 8.11.1 under `~/.gradle/wrapper/dists`. Keep Google Maven reachable (VPN/split tunnel) when building.
- Release keystore: `android/keystore.jks` + `android/keystore.properties` (password `ShelemLive2026Key!`, alias `shelem`) — kept out of git; back it up.

### Real waiting rooms, seat invites & invite privacy — 2026-12-20
- No bots in official/private tables: `MatchmakingScreen.tsx` now enters/polls a real room via `/api/rooms/enter|:id|:id/ready|:id/leave|:id/invite|:id/decline|:id/kick`. Bots remain only in practice modes.
- Tables screen occupancy is live (`/api/rooms/summary`), no hardcoded `playersOnline`.
- Invite an empty seat from the waiting room: friends, matched phone contacts (`shelem_matched_contacts` in localStorage), or any `@handle` / phone via `/api/users/lookup`. The invitee gets a `TABLE_INVITE` notification with accept/decline (`GET /api/notifications`).
- Privacy (Settings modal): `invitePolicy` = EVERYONE | CONTACTS | FRIENDS | NOBODY (who may add me to a table); `inviteNotifyPolicy` = EVERYONE | CONTACTS | FRIENDS | NEVER (whose invites notify me). Stored on the account via `POST /api/user/privacy`.
- Server matching: `/api/contacts/match` persists matched account ids (`contactUserIds`); `/api/friends/add` persists the server-side friend list used by the FRIENDS/CONTACTS rules.
- Server data additions: `db.rooms`, `db.notifications` (stored in `.data/shelem-ledger.json`).
- Note: the card-game play state itself is still client-side vs bots; the waiting room, seats, invites and the live WebRTC camera/voice room are real now.

---

## 6. Production Go-Live & Backend Deployment Handover (2026-12-27 — Agent Playbook)

> **CRITICAL PRODUCT RULE — DO NOT REMOVE PRACTICE BOTS:**
> The user explicitly requires keeping **Practice Bot** (`بازی تمرینی با بات`) enabled permanently in production for **both** 2-player mini-games:
> 1. **Card Speed Duel (`دوئل سرعت کارت`)**: `server/duelTestBot.ts` + `POST /api/duel/test-bot`. Keep `DUEL_TEST_BOT_ENABLED=true` in `/etc/shelem/shelem-api.env` (note: `isDuelTestBotEnabled()` defaults to `true` unless explicitly set to `false`). Do **not** strip `[DUEL-TEST-BOT]` blocks.
> 2. **Tjoker Archer (`توکر کماندار`)**: `POST /api/pinwheel/bot` inside `server/pinWheelDuel.ts`. Always enabled; keep untouched.

### 6.1 Mini-Games Architecture & Route Inventory (Live-Ready on `server.ts`)

| Game / Feature | Backend Module | Client Component(s) | Live API Endpoints | State Store (Current -> Production Scale) |
| :--- | :--- | :--- | :--- | :--- |
| **Card Speed Duel** (`دوئل سرعت کارت`, 4 rounds: ♠ + ♥ + ♣ + ♦; 1/2/3/4 pts) | `server.ts` (`duelRooms`, `duelWaiters`, `duelQueue`) + `server/duelTestBot.ts` | `mobile-rn/src/components/CardSpeedDuelGame.tsx` | `POST /api/duel/matchmake`, `/create`, `/join`, `GET /rooms/:roomId`, `GET /rooms/:roomId/wait` (long-poll 14s), `POST /rooms/:roomId/tap`, `POST /api/duel/test-bot`, `POST /rooms/:roomId/mic`, `POST /rooms/:roomId/next-round`, `POST /rooms/:roomId/rematch`, `POST /rooms/:roomId/invite`, `POST /rooms/:roomId/leave` | Single-node `Map` in `server.ts` -> Move to **Redis** (`duel:room:{id}`, `duel:queue`) or **Go + Redis** when horizontally scaling >1 Node worker |
| **Tjoker Archer** (`توکر کماندار`, rotating wheel + suit wedges, 3-rotation turn clock, 4 escalating rounds, 2.8s circular collision zoom) | `server/pinWheelDuel.ts` (`registerPinWheelDuelRoutes`) | `mobile-rn/src/components/PinWheelDuelGame.tsx` | `POST /api/pinwheel/matchmake`, `/create`, `/join`, `/bot`, `GET /rooms/:roomId`, `GET /rooms/:roomId/wait` (long-poll 14s), `POST /rooms/:roomId/shoot`, `POST /rooms/:roomId/mic`, `POST /rooms/:roomId/next-round`, `POST /rooms/:roomId/rematch`, `POST /rooms/:roomId/invite`, `POST /rooms/:roomId/leave` | Single-node `Map` in `server/pinWheelDuel.ts` -> Move to **Redis** or Go worker with monotonic server clock |
| **Mutual 15s Round Rest + Early Skip** | `server.ts` & `server/pinWheelDuel.ts` | Both 2P components (`round_over` phase) | `POST /api/duel/rooms/:roomId/next-round` & `POST /api/pinwheel/rooms/:roomId/next-round` (`roundOverEndsAt = now + 15_000`, `nextRoundVotes: string[]`; both votes skip timer immediately; Practice Bot auto-agrees only after human votes) | Server timer per room + version bump broadcast |
| **Live Voice Chat (WebRTC Audio)** | `server.ts` (`/api/rtc/*`) + `coturn` | `mobile-rn/src/media/LiveMediaBridge.tsx` (`duel_${roomId}`, `pinwheel_${roomId}`) | `GET /api/rtc/ice`, `POST /api/rtc/join`, `POST /api/rtc/signal`, `GET /api/rtc/poll`, `POST /api/rtc/leave` | In-memory `rtcRooms` (move to Redis Pub/Sub for multi-instance) |
| **Deep Links & Friend Invites** | `server.ts` (`notifications`) | `MiniGamesScreen.tsx`, `CardSpeedDuelGame.tsx`, `PinWheelDuelGame.tsx` | `/?duel=DUEL-XXXX`, `/?pinwheel=PIN-XXXX`, `GET /api/notifications` (`DUEL_INVITE`, `PINWHEEL_INVITE`) | Persisted in ledger JSON / PostgreSQL `notifications` |
| **Solo Mini-Games** (`توکر دونده` & `پرواز توکر`) | Client-side + best score persistence | `JokerJumpMiniGame.tsx`, `FlappyTjokerMiniGame.tsx`, `MiniGamesScreen.tsx` | `localStorage` best scores + brand assets (`public/assets/brand/tjoker-*.webp`) | Static CDN / Vite `dist/assets/brand/` |

### 6.2 Immediate Production Deploy Steps (Node.js Single-Instance VPS — Live Now)

Use this procedure to push the latest repository build live on the VPS (`40.233.70.119`, `shelem-web.service`):

1. **Pull, Install & Compile Both Bundles (`dist/` + `dist-server/server.mjs`)**:
   ```bash
   ssh -p 35757 ubuntu@40.233.70.119
   cd /opt/shelem
   git pull origin main
   npm ci --omit=dev || npm install
   npm run build:all
   ```
   > **Important:** `npm run build:all` runs `vite build` (outputs client bundle & `public/assets/brand/*.webp` into `dist/`) AND `esbuild server.ts` (outputs `dist-server/server.mjs`). Verify `dist-server/server.mjs` and `dist/assets/brand/tjoker-card-duel.webp`, `tjoker-archer.webp`, `tjoker-archer-aim.webp` exist before restarting.

2. **Environment Variables (`/etc/shelem/shelem-api.env` or systemd `EnvironmentFile`)**:
   ```ini
   NODE_ENV=production
   PORT=8100
   DATA_DIR=/opt/shelem/.data
   APP_PUBLIC_URL=https://shelem.ccmaker.ir
   DUEL_TEST_BOT_ENABLED=true
   # WebRTC coturn credentials for 4P Shelem & 2P Mini-Game voice chat:
   TURN_SECRET=<strong-coturn-shared-secret>
   TURN_HOST=shelem.ccmaker.ir
   TURN_TLS_HOST=turn.ccmaker.ir
   TURN_PUBLIC_IP=40.233.70.119
   ```

3. **Systemd Service (`/etc/systemd/system/shelem-web.service`) & Sticky Single Worker**:
   - Run **1 process** (`ExecStart=/usr/local/bin/node /opt/shelem/dist-server/server.mjs`) until in-memory maps (`duelRooms`, `pinWheelRooms`, `rtcRooms`, `rooms`) are migrated to Redis. Multiple Node workers behind round-robin would split long-poll `/wait` and matchmaking state.
   - Restart & inspect logs:
     ```bash
     sudo systemctl daemon-reload
     sudo systemctl restart shelem-web
     sudo journalctl -u shelem-web -n 60 --no-pager
     ```

4. **Reverse Proxy (Caddy) & Firewall Checklist**:
   - Ensure Caddy proxies `https://shelem.ccmaker.ir` -> `127.0.0.1:8100` with response streaming / long-poll idle timeouts `>= 60s` so `/api/duel/rooms/:id/wait`, `/api/pinwheel/rooms/:id/wait`, and `/api/rtc/poll` (12–14s holds) never get `504 Gateway Timeout`.
   - Confirm firewall/cloud security list allows:
     - `TCP 80, 443` (HTTPS web + WebView wrapper)
     - `TCP/UDP 3478`, `TCP 5349`, `UDP 49160-49200` (coturn STUN/TURN for live duel microphone audio across mobile NAT/carrier CGNAT)

### 6.3 Backend Engineering Tasks for Horizontal Scaling & Go Migration (`go-backend/`)

When ready to scale beyond a single Node instance or move mini-games into `go-backend/`:

1. **Externalize Ephemeral Room State to Redis**:
   - Replace in-memory `Map`s (`duelRooms`, `duelQueue`, `pinWheelRooms`, `pinWheelQueue`, `rtcRooms`) with Redis keys + TTL (`EX 1800`) and Redis Pub/Sub (`room:{id}:events`) so multiple Go/Node instances can serve any `/wait` long-poll or WebSocket upgrade seamlessly.
2. **Match History, Anti-Abuse & Optional Coin Rewards**:
   - Persist completed 2P duel results (`winnerId`, `roundHistory`, timestamps) into PostgreSQL `minigame_matches` table (idempotent by `roomId + round`).
   - Add per-IP / per-user token-bucket rate limiting on `/matchmake`, `/create`, `/tap` (min ~35ms), and `/shoot` (min ~60ms), plus account-level concurrent room limit (1 active room per user).
   - If awarding coins/XP for 2P mini-game wins later, exclude rooms where `opponent.userId` starts with `bot_duel_` or `bot_pin_` so Practice Bots cannot be farmed for rewards.
3. **Time Synchronization (Critical for Tjoker Archer)**:
   - Both client and server use RTT-filtered offset (`serverOffsetRef`) + monotonic `performance.now()` phase anchoring. Ensure NTP (`chrony` / `systemd-timesyncd`) is active on all backend hosts and include `serverTime: Date.now()` in every room payload so rotating wheel collision checks remain deterministic and jump-free.
4. **WebSocket Upgrade Option (Optional Optimization)**:
   - Long-poll `/wait` already gives sub-50ms LAN turn updates and survives restrictive proxies cleanly. If moving to Go/WebSockets later, keep `/wait` as fallback or migrate `CardSpeedDuelGame.tsx` / `PinWheelDuelGame.tsx` + `LiveMediaBridge` together.

### 6.4 Post-Deploy Smoke Test Checklist (Run After Going Live)

- [ ] **Health & Static Assets**:
  - `curl -fsS https://shelem.ccmaker.ir/api/market/config` -> `200`
  - `curl -I https://shelem.ccmaker.ir/assets/brand/tjoker-card-duel.webp` -> `200 image/webp`
  - `curl -I https://shelem.ccmaker.ir/assets/brand/tjoker-archer-aim.webp` -> `200 image/webp`
- [ ] **Card Speed Duel (2P Live + Practice Bot)**:
  - Open **مینی‌گیم‌ها -> دونفره -> دوئل سرعت کارت**.
  - Start **بازی تمرینی با بات**: verify 3-2-1 countdown, tap `A`..`K` spades in Round 1, confirm 15s rest timer + clicking **«برو راند بعد»** immediately starts Round 2.
  - Test 2 real devices via **بازی با حریف تصادفی** AND **ایجاد میز** (`?duel=DUEL-XXXX` invite code), confirm Round 1–4 progression (`1 / 2 / 3 / 4` pts), and verify tapping the opponent's avatar opens their public profile.
  - Verify clicking **«برو راند بعد»** on device A shows `(۱/۲)` waiting state until device B also clicks (or 15s elapses).
- [ ] **Tjoker Archer (2P Live + Practice Bot)**:
  - Open **مینی‌گیم‌ها -> دونفره -> توکر کماندار**.
  - Verify wheel rotates smoothly without jumping, pins land right at the 6 o'clock golden arrow tip, colliding triggers the ~2.8s circular zoomed collision lens, followed by the 15s rest + **«برو راند بعد»** card.
  - Test 2 real devices over mobile data + Wi-Fi with microphone toggled **ON** to confirm `coturn` TURN relay audio works both ways.
- [ ] **Solo Games**:
  - Verify **توکر دونده** and **پرواز توکر** launch, persist personal best records, and show crisp 3D icons cleanly framed on `MiniGamesScreen`.

---

## 7. Online Backgammon (`تخته نرد آنلاین`) & Recent Updates (2026-12-29)

> **CRITICAL PRODUCT RULE — DO NOT REMOVE PRACTICE BOTS:**
> All three 2-player mini-games must keep their Practice Bot enabled permanently:
> 1. **Card Speed Duel**: `POST /api/duel/test-bot`
> 2. **Tjoker Archer**: `POST /api/pinwheel/bot`
> 3. **Online Backgammon**: `POST /api/backgammon/bot` (`bot_bg_practice`)

### 7.1 Backgammon Architecture & Assets

- **Server engine**: `server/backgammonDuel.ts` (`registerBackgammonRoutes` wired in `server.ts`).
  - Official tournament rules: standard 24-point starting layout, per-player home board at bottom-right, doubles (4 moves), forced max-die / higher-die rule, bar re-entry priority, hitting blots, bearing off (exact or furthest-point overshoot), match to **3 points** (**Normal +1**, **Mars/Gammon +2**, **Black Mars/Backgammon +3**).
  - Real-time sync via shared WebSocket hub `server/minigameWs.ts` (`game: 'backgammon'`) with automatic REST long-poll fallback (`GET /api/backgammon/rooms/:roomId/wait`).
  - Mutual 15s round rest with early **«برو دست بعد»** skip (`POST /api/backgammon/rooms/:roomId/next-round`), rematch voting, WebRTC voice chat (`backgammon_${room.id}`), and friend invites (`TABLE_INVITE`, `roomId: backgammon:<id>`, deep link `?backgammon=BG-XXXX`).
  - Routes:
    - `POST /api/backgammon/matchmake`
    - `POST /api/backgammon/create`
    - `POST /api/backgammon/join`
    - `POST /api/backgammon/bot`
    - `GET  /api/backgammon/rooms/:roomId`
    - `GET  /api/backgammon/rooms/:roomId/wait`
    - `POST /api/backgammon/rooms/:roomId/roll`
    - `POST /api/backgammon/rooms/:roomId/move`
    - `POST /api/backgammon/rooms/:roomId/mic`
    - `POST /api/backgammon/rooms/:roomId/next-round`
    - `POST /api/backgammon/rooms/:roomId/rematch`
    - `POST /api/backgammon/rooms/:roomId/invite`
    - `POST /api/backgammon/rooms/:roomId/leave`
- **Client UI**:
  - `mobile-rn/src/components/BackgammonDuelGame.tsx` — replaces the "Coming Soon" (`duoPreviewGames`) card in `mobile-rn/src/screens/MiniGamesScreen.tsx`.
  - Deep link `?backgammon=BG-XXXX` and `backgammon:` notification acceptance wired in `mobile-rn/App.tsx`.
  - Full `kbg_*` translations in `mobile-rn/src/i18n/rn-{fa,en,ar}.json` (including exit confirmation modal strings `kbg_exit_confirm_*`).
  - Optimized WebP assets under `public/assets/brand/` (added to `public/assets/asset-manifest.json`):
    - `bg-board.webp` (`724x834`), `bg-checker-green.webp`, `bg-checker-green-matte.webp`, `bg-checker-gold.webp`, `bg-header.webp`, `bg-footer.webp`, `bg-btn-gold.webp`, `tjoker-backgammon.webp`, plus `public/assets/ui-s/s-tog-blank.webp` for Mini-Games 1P/2P toggle.
  - Latest UI/UX polish: full-width taller board (`maxHeight: 920`), capped 5-checker stack (`MAX_VISIBLE_STACK = 5`) with `+` count badge when `>5`, left-half on-board animated `GoldDie` pair with synthesized Web Audio dice rattle (`playDiceRollSound`), active-only right-half on-board Roll/Confirm action button, spine doubling cube `×N` badges above/below hinges, smart bottom-left Double (`×N`)/Undo (`↩`) slot + server/bot doubling cube (`/double`, `/double-respond`, `double_drop`, stake multiplier), **global anti-selection / Android Chrome anti-long-press popup lock** (`src/index.css` `!important` + `pointer-events: none` on `img/picture` + capture-phase blockers in `src/main.tsx`), and **MiniGames** (Solo left / Duo right default with 1P/2P icons) + **Tables** (Shelem left / Hokm right default) tab updates.

### 7.2 Deploy & Post-Deploy Checklist

1. On the VPS: `git pull origin main`, `npm install`, `npm run build:all` (builds both `dist/` and `dist-server/server.mjs`), then `sudo systemctl restart shelem-web`.
2. Smoke tests:
   - `curl -I https://shelem.ccmaker.ir/assets/brand/tjoker-backgammon.webp` -> `200 image/webp`
   - `curl -I https://shelem.ccmaker.ir/assets/brand/bg-board.webp` -> `200 image/webp`
   - Open **مینی‌گیم‌ها → دونفره → تخته نرد آنلاین**: verify **بازی تمرینی با بات** rolls dice, highlights legal moves with `+die` trajectory arcs, allows **Undo**, enforces max-die rule, updates pip/off counts, and switches turns cleanly over WebSocket.
   - Test 2 real devices via **بازی با حریف تصادفی** and `?backgammon=BG-XXXX` invite code, verify mic audio and 15s mutual rest + **«برو دست بعد»**.
3. If migrating to `go-backend/`, port `server/backgammonDuel.ts` + Redis room state and keep `bot_bg_*` excluded from any future coin/XP rewards.


