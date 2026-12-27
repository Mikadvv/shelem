# Tjoker — Agent & Developer Handover

Last updated: 2026-12-19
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

### Card Speed Duel — Practice Bot Note (Updated 2026-12-27)
> **Status update:** The user requested to **KEEP** the solo practice bot (`بازی تمرینی با بات`) enabled permanently for both **Card Speed Duel** and **Spinning Pin Wheel Duel** (`POST /api/pinwheel/bot` in `server/pinWheelDuel.ts`). For production deployment, set `DUEL_TEST_BOT_ENABLED=true` if you want the Card Speed Duel practice bot active in `NODE_ENV=production` as well (the Pin Wheel practice bot is already always enabled). Only follow the removal steps below if you later decide to remove the Card Speed Duel bot.

1. **Optional Runtime Kill-Switch (No Code Change Needed)**:
   - Set environment variable `DUEL_TEST_BOT_ENABLED=false` (or simply run with `NODE_ENV=production` without setting `DUEL_TEST_BOT_ENABLED=true`).
   - When disabled, `POST /api/duel/test-bot` returns `404` and no bot timers run.

2. **Delete the Isolated Bot Module**:
   - Delete `server/duelTestBot.ts`.

3. **Remove Every Marked Code Block**:
   Run `grep -rn "DUEL-TEST-BOT" server.ts mobile-rn/src/` and delete every block between `// [DUEL-TEST-BOT START]` and `// [DUEL-TEST-BOT END]`:
   - `server.ts`:
     - Lines ~15–26: Imports from `./server/duelTestBot.ts`
     - Lines ~6833–6835 & ~6874–6876: `clearDuelBotTimer(...)` hooks inside `applyDuelTap` / `duelPrune`
     - Lines ~6908–6925 & ~6933–6935: `kickDuelBotIfPresent(roomId)` helper and call on `countdown → playing`
     - Lines ~7149–7176: `POST /api/duel/test-bot` endpoint
     - Lines ~7216–7221: Bot rematch auto-vote in `/api/duel/rooms/:roomId/rematch`
     - Lines ~7246–7248: `clearDuelBotTimer(roomId)` inside `/api/duel/rooms/:roomId/leave`
   - `mobile-rn/src/api/client.ts`:
     - `duelStartTestBot()` helper
   - `mobile-rn/src/components/CardSpeedDuelGame.tsx`:
     - `duelStartTestBot` import
     - `handleStartTestBot()` callback
     - `opp.userId.startsWith('bot_duel_')` short-circuit inside `handleInspectOpponent()`
     - Lobby **"بازی تستی با بات"** button (`testBotWrap`) and its styles (`testBotWrap`, `testBotBtn`, `testBotBtnTxt`, `testBotNote`)

4. **Remove Temporary i18n Keys** from `mobile-rn/src/i18n/rn-fa.json`, `rn-en.json`, `rn-ar.json`:
   - `kduel_btn_test_bot`
   - `kduel_test_bot_note`
   - `kduel_bot_bio`

5. **Production Backend Check (Keep Real Endpoints Intact)**:
   - Keep `/api/duel/matchmake`, `/api/duel/create`, `/api/duel/join`, `/api/duel/rooms/:roomId`, `/api/duel/rooms/:roomId/wait`, `/api/duel/rooms/:roomId/tap`, `/api/duel/rooms/:roomId/mic`, `/api/duel/rooms/:roomId/rematch`, `/api/duel/rooms/:roomId/leave`, `/api/duel/rooms/:roomId/invite`.
   - Note: Current duel room state lives in memory inside `server.ts`. For multi-instance scaling on the production backend, move duel rooms and matchmaking queue into Redis/PostgreSQL (or Go backend) with atomic round-win checks.
   - Verify after removal: rebuild with `npm run build:all`, confirm `grep -rn "DUEL-TEST-BOT" server.ts mobile-rn/src/` returns nothing, confirm `POST /api/duel/test-bot` returns `404`, and confirm only real matchmaking / friend challenge buttons remain in the lobby.

