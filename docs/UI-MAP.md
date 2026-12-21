# UI-MAP — the names of everything on the screen

This file is the **dictionary**. Every surface of the app has one stable id and one stable
component name here, and the code, the design files, the tickets and the screenshots all use
those names and nothing else. Root `package.json` already reserves the place:
`workspaces: ["apps/*"]`, `apps/ui` = Expo universal app (`@shelem/ui`) → web/PWA, Android, iOS,
with the logic in `backend/` (Go) and `proto/` (the wire contract) untouched.

Three laws sit above everything else in this file:

1. **The UI knows nothing.** `src/ui/**` never imports the network, storage, navigation, the game
   engine or any store. A screen is a pure function of the data handed to it: `vm` in, `on*` out.
2. **One name per thing.** A surface is named once here; the component, the route, the testID, the
   Figma/PSD frame, the screenshot and the ticket carry that same name.
3. **The sheet is the geometry.** Art is placed by the sheet's own fractions (across `/756`,
   down `/1344`) exactly as `docs/LIVE-PLAYBOOK.md` lays down; no eyeballed numbers, ever.

---

## 1. The naming law (how a name is built)

### 1.1 Ids

| prefix | what it names | example |
| --- | --- | --- |
| `SHELL-` | persistent chrome that lives on every screen | `SHELL-010 TopStatusPanel` |
| `S-` | a screen (a route with its own art) | `S-030 HomeLobbyScreen` |
| `OV-` | an overlay over a screen (modal, sheet, drawer, toast, banner) | `OV-021 BuyCoinsSheet` |
| `MN-` | a menu / chooser (a control that picks one of N, incl. the tab bar) | `MN-010 BottomTabBar` |
| `LS-` | a list/table surface (a scrollable collection) | `LS-020 RoomListTable` |
| `IT-` | one row/tile/card inside a list | `IT-021 RoomRow` |
| `CM-` | a reusable component of the kit | `CM-030 CapsuleButton` |
| `TH-` | a token (colour, space, type, z, motion) | `TH-210 colors.gold.500` |
| `AS-` | an asset or asset group | `AS-120 kit ui-h` |

Ids are stable and never reused. A new surface takes the next free number in its family, so
`OV-022` is born after `OV-021` even if it looks more important.

### 1.2 Components, files, folders

```
apps/ui/
  src/
    ui/                 ← the pure kit: no logic, ever
      stage/            Stage.tsx, useStage.ts, units.ts        (SHELL-020)
      shell/            AppShell.tsx, TopStatusPanel/, BottomTabBar/
      screens/          HomeLobby/, TableFelt/, Gate/ …          (S-*)
      overlays/         SheetHost/, BuyCoinsSheet/, BidPanel/ …  (OV-*)
      menus/            TableDrawer/, ThemePicker/ …             (MN-*)
      lists/            RoomList/, LeagueCarousel/ …             (LS-* + IT-*)
      kit/              Button/, Panel/, Chip/, Row/, Field/ …   (CM-*)
      theme/            tokens.ts, theme.ts, useTheme.ts         (TH-*)
      i18n/             keys.ts, fa.ts, useT.ts
      assets/           kits/ui-h.ts, images/…, fonts/           (AS-*)
      types/            vm.ts  (the contract the app fills)
    app/                ← the only layer that touches the world
      navigation/       routes.ts, RootNavigator.tsx
      adapters/         apiToVm/*.ts   (backend payload → vm)
      data/             api client, storage, socket
      providers/        UiRoot.tsx  (theme + direction + i18n + stage)
      screens/          containers: read data, build vm, render <XScreen/>
  assets/               the PNG cuts + fonts (from backend/cmd/play/web/assets)
  app.json  eas.json  package.json  tsconfig.json  eslint.config.js
```

Rules that a linter enforces (`npm run ui:boundary`, wired next to `ui:check-strings`):

* every folder under `src/ui/` is one component folder: `X.tsx`, `X.styles.ts`, `X.types.ts`,
  `index.ts` (barrel) — a component never reaches into another's internals;
* `src/ui/**` may import `react`, `react-native`, `react-native-svg`, `reanimated`, `expo-font`,
  its own `theme`/`i18n`/`assets` — **nothing else**; no `fetch`, no `navigation`, no `store`;
* Persian text never appears in `src/ui/**`; it lives in `i18n/fa.ts` behind a key
  (`home.banner.prize`), and `check:strings` fails the build if a literal slips in;
* every interactive component carries `testID="CM030.primary.pressed"` = `<id without the dash>.<part>.<state>`;
* a colour, radius, duration or font size is never a literal in a component: it comes from `theme`.

### 1.3 Props

```ts
// src/ui/types/vm.ts — the contract; the app fills it, the UI only reads it
export type HomeLobbyVm = {
  who:   { name: string; handle?: string; avatarUri?: string; vip?: boolean };
  money: { coins: number; usdt: number; show: boolean };      // show:false for a guest
  banner: { slides: BannerSlide[]; index: number };
  doors:  { online: DoorVm; league: DoorVm; privateTable: DoorVm };
  wheel:  { caption: string };
  tray:   { coins: string; note: string; enabled: boolean };
  tiles:  { market: TileVm; invite: TileVm; friends: TileVm };
  live:   { table?: LiveTableVm };
};
export type HomeLobbyProps = {
  vm: HomeLobbyVm;
  onPressDoor(key: 'online' | 'league' | 'private'): void;
  onPressBanner(direction: -1 | 1): void;
  onPressTray(): void;
  onPressTile(key: 'market' | 'invite' | 'friends'): void;
  onPressAccount(): void;
  onOpenTab(tab: TabKey): void;
};
```

Every screen follows that shape: `vm` (what to show), `on*` (what the user did), `slots` (rare),
and **no other prop**. No component fetches, remembers a route, or reads a clock of its own —
except the components the design gives their own life (the felt clock, the wheel's spin), which
take it as a prop or a callback so they can be driven from a fixture in the gallery.

### 1.4 testID grammar

```
CM030.primary.pressed      component . variant . state
S030.door.league           screen   . element . key
OV021.pack.3               overlay  . element . index
LS020.row.7.private        list     . row     . index . kind
```

---

## 2. The house: SHELL + screens

### 2.1 Shell (present on every screen below)

| id | name | what it is | kit/art |
| --- | --- | --- | --- |
| `SHELL-010` | `TopStatusPanel` | the navy plate (sheet y 0…155) + gold hairline (156…161) + the sheet's seam `(322,0)→(255,157)`; carries the avatar medallion, name + handle, the coin bar, the tether bar, gear, hamburger, bell — or hides the money outright for a guest | `ui-h`, one SVG + the pieces |
| `SHELL-020` | `Stage` | the coordinate space: `W = min(460, vw, vh / 2.1674)`, `Y = W × 2.1674`, plus `sx/sy`; every screen renders inside it | — |
| `SHELL-030` | `BottomTabBar` | the navy plate (sheet y 1233…1344), gold hairline, the lit middle well, five marks with captions | `ui-h`, svg + 5 cuts |
| `SHELL-040` | `SafeArea` | notch/home-indicator insets; the stage never moves for them | — |

### 2.2 Screens

| id | name | Persian | what it is | art kit | opened from |
| --- | --- | --- | --- | --- | --- |
| `S-000` | `BootSplashScreen` | اسپلش | brand lockup while the session is read | `ui-g` logo | app start |
| `S-010` | `GateScreen` | دروازه | the promise + «ورود با جیمیل» + «بازی مهمان», rules checkbox | `ui-g` (frame, cast, panel, logo, bg) | first run / any staked control as a guest |
| `S-020` | `HandleClaimScreen` | انتخاب آیدی | `@handle` field, live availability, rules line, one button | `ui-h` field art | after the first sign-in |
| `S-030` | `HomeLobbyScreen` | خانه | the reference's lobby: banner, three plaques, wheel + tray, three tiles | `ui-h` | tab 3 / after anything |
| `S-040` | `HomeLeaguesScreen` | لیگها | the tiers as a swipeable carousel (stake, pot, prize, skill, CTA) | `ui-h` + `league-*-cut.png` | tab 1, the league plaque, the banner |
| `S-045` | `HomeMarketScreen` | مارکت / فروشگاه | the purse at the top (coins, tether, owed) + the ways in/out + the coin book | `ui-h` | tab 2, the «مارکت تتر و سکه» tile |
| `S-050` | `PurseWalletScreen` | کیف پول | balance, buy, withdraw, transfer, test deposit, statement | `ui-h` | `S-045`, the money bars |
| `S-055` | `RewardsBoxScreen` | صندوق جوایز | wheel state, ads left today, invitations made, and their doors | `ui-h` | tab 5 |
| `S-060` | `AccountProfileScreen` | دوستان و چت · حساب من | profile, handle, friends, invite link, board theme, sign out | `ui-h` | tab 4, the medallion |
| `S-070` | `RoomListScreen` | انتخاب میز | public/private toggle, the room rows, join-by-code, «میز من» | `ui-s` | the online-game plaque |
| `S-080` | `MatchmakingScreen` | میز در انتظار بازیکن | the wooden ring, four seats, invite bar, chat bar, leave | `ui-m` | sitting down at a table that has not dealt |
| `S-090` | `TableFeltScreen` | میز بازی | the felt: clock, pot, four seats, the trick, the hand, the two action buttons, the message bar | `ui-t` (+ `ui-miz` kit) | a room that is running |
| `S-100` | `RoomSetupScreen` | ساخت میز | stake and rule pickers before a private table exists | — | «میز خصوصی» |

Not in v1, reserved ids so nobody invents their own: `S-110 SpectateScreen`,
`S-120 TournamentScreen`, `S-130 FriendsChatScreen`, `S-140 StoreScreen` (IAP), `S-150 OnboardingRules`.

### 2.3 The game-table family (`TBL-`)

A "table" is a context, not a screen: which art, which stake, who is allowed. The context is
passed down as a prop, never read from a store inside the UI.

| id | name | meaning |
| --- | --- | --- |
| `TBL-010` | `PublicTableCtx` | open rooms, fixed stakes, anyone may sit |
| `TBL-020` | `PrivateTableCtx` | created with a code, invited friends only |
| `TBL-030` | `LeagueTableCtx` | a tier (`rookie…legend`), entry fee, ladder prize |
| `TBL-040` | `PracticeTableCtx` | offline/bot play, no stake, no balance shown |
| `TBL-050` | `StakedTableCtx` | `TBL-0x` + camera/mic required, liveness on (`OV-105`) |

---

## 3. Overlays (`OV-`)

| id | name | Persian | kind | what it shows |
| --- | --- | --- | --- | --- |
| `OV-010` | `SheetHost` | میزبان شیت | bottom sheet | the one frame every money sheet opens in: scrim, grabber, title, close, error line |
| `OV-021` | `BuyCoinsSheet` | خرید سکه | sheet | four pack tiles, the price line, the note |
| `OV-022` | `WithdrawUsdtSheet` | برداشت تتر | sheet | amount + address + limits + submit |
| `OV-023` | `TransferSheet` | انتقال | sheet | recipient, asset, amount, submit |
| `OV-024` | `TestDepositSheet` | شارژ آزمایشی | sheet | dev-only top-up |
| `OV-025` | `MarketBookSheet` | دفتر مارکت | sheet | the coin book: last price, the orders |
| `OV-026` | `LuckyWheelSheet` | گردونهٔ شانس | sheet | the wheel, its segments, spin, the day's state |
| `OV-027` | `WatchAdSheet` | تماشای تبلیغ | sheet | the ad player, «دریافت جایزه», the daily cap |
| `OV-028` | `ReferralSheet` | دعوت دوستان | sheet | your code, the share link, the invited count |
| `OV-029` | `PurseBookSheet` | دفتر کیف پول | sheet | the three balances + the last lines |
| `OV-030` | `BidPanelOverlay` | پنل پیشنهاد | modal over the felt | the bid number, −/+, quick amounts, pass/interfere, the state it is in |
| `OV-040` | `HandResultOverlay` | نتیجهٔ دست | modal over the felt | who won, the pot, your gain/loss, «بازی دوباره» / «بازگشت به خانه» |
| `OV-050` | `EmojiPickerOverlay` | شکلک | modal | the emoji grid |
| `OV-060` | `GiftSenderOverlay` | هدیه | modal | the gift grid + the send button |
| `OV-070` | `TableDrawer` | منوی میز | drawer from the left | the felt's own menu: theme, sound, haptics, rules, leave |
| `OV-080` | `ToastHost` | پیام کوتاه | toast | one line, success or failure, auto-dismiss; the only place a server line is shown |
| `OV-085` | `LiveTableStrip` | میز تو در جریان است | card over the lobby | "you are sitting at a table": state, pot, seats, resume/start/cancel |
| `OV-090` | `ProfileAskCard` | کارت پروفایل | card over the lobby | asks for sign-in, or for the handle, in place |
| `OV-095` | `JoinByCodeBox` | ورود با کد | inline box | the code field + «نشستن روی میز» |
| `OV-100` | `ConfirmDialog` | تأیید | dialog | one question, two answers (leave a table, spend coins) |
| `OV-105` | `PermissionSheet` | دوربین و میکروفون | sheet | camera/mic consent at a staked table, with the rule in plain words |
| `OV-110` | `OfflineBanner` | اتصال قطع شد | banner | the connection is gone; retrying |
| `OV-120` | `UpdateBanner` | نسخهٔ تازه | banner | a new build is available |
| `OV-130` | `FirstRunCoach` | راهنمای اول | coach marks | three taps that explain the lobby, shown once |

One host, many contents: `OV-010 SheetHost` holds `OV-021…029`, `OV-080 ToastHost` holds every
toast, and nothing else may draw a scrim of its own.

## 4. Menus and choosers (`MN-`)

| id | name | Persian | picks |
| --- | --- | --- | --- |
| `MN-010` | `BottomTabBar` | نوار پایین | خانه / لیگها / مارکت · فروشگاه / دوستان و چت / صندوق جوایز |
| `MN-020` | `HomeDoorStack` | پلاکهای خانه | بازی آنلاین ۴ نفره / لیگ شلم / میز خصوصی |
| `MN-030` | `HomeTileRow` | کاشیهای خانه | مارکت تتر و سکه / دعوت و رفال / چت و دوستان |
| `MN-040` | `LeagueCarousel` | کاروسل لیگها | one tier, with its dots and its swipe (`LS-010` inside) |
| `MN-050` | `BannerCarousel` | بنر لیگ | one league slide, with `‹ ›` and three dots |
| `MN-060` | `ThemePicker` | انتخاب تم | warrior / flowers / yalda (from `board.js`'s three boards) |
| `MN-070` | `AmountStepper` | شمارندهٔ مبلغ | − / + with the quick chips (`LS-140`) |
| `MN-080` | `SuitTrumpPicker` | انتخاب خال | the trump suit and the joker badge |
| `MN-090` | `SortFilterBar` | فیلتر میزها | public/private, stake range, free seat |
| `MN-100` | `ProfileMenu` | منوی حساب | account, statement, sign out |

## 5. Lists, tables and rows (`LS-`, `IT-`)

| list id | name | rows | row id | row name |
| --- | --- | --- | --- | --- |
| `LS-010` | `LeagueCarouselList` | one card per tier | `IT-011` | `LeagueCard` (emblem, tier, stake, pot, prize, skill, CTA) |
| `LS-020` | `RoomListTable` | the open rooms | `IT-021` | `RoomRow` (stake, seats filled, pot, code, join) |
| `LS-021` | — | your own room | `IT-022` | `MyRoomRow` (resume, cancel, invite) |
| `LS-030` | `MarketBookTable` | the coin book | `IT-031` | `MarketOrderRow` (price, size, side) |
| `LS-040` | `StatementList` | the ledger | `IT-041` | `StatementRow` (kind, counterparty, ±amount) |
| `LS-050` | `PackTileGrid` | coin packs | `IT-051` | `PackTile` (coins, price, badge) |
| `LS-060` | `ContactList` | friends | `IT-061` | `ContactRow` (avatar, handle, presence) |
| `LS-070` | `PlayerDirectoryList` | players | `IT-071` | `PlayerRow` (avatar, handle, add) |
| `LS-080` | `EmojiGrid` | emoji | `IT-081` | `EmojiCell` |
| `LS-090` | `GiftGrid` | gifts | `IT-091` | `GiftCell` (art, price, owned) |
| `LS-100` | `SeatList` | the four seats | `IT-101` | `SeatCard` (ring avatar, name plate, ready/bid/clock, cam/mic) |
| `LS-110` | `HandFan` | your hand | `IT-111` | `CardFace` (rank, suit, playable, selected) |
| `LS-111` | — | backs | `IT-112` | `CardBack` |
| `LS-120` | `TrickPile` | the trick on the felt | `IT-121` | `PlayedCard` (owner seat, winning) |
| `LS-130` | `KittyStack` | پشت / کیت | `IT-131` | `KittyCard` |
| `LS-140` | `QuickChipRow` | مبالغ سریع | `IT-141` | `AmountChip` |
| `LS-150` | `StatTileRow` | آمار | `IT-151` | `StatTile` (label, value, tone) |

Every list is a `FlatList` with `keyExtractor` = the surface id + the entity id
(`LS020.row.<roomId>`), and every row is a **pure** component: it receives one entity and one
`onPress`. No list fetches, no list sorts the data on its own — the vm arrives ordered.

## 6. The kit (`CM-`) — sizes and states

| id | name | variants / states |
| --- | --- | --- |
| `CM-010` | `Stage` | `mode: fit \| stretch \| cover` |
| `CM-020` | `ArtButton` | a cut-art control: `normal, pressed, disabled, loading, selected` |
| `CM-030` | `CapsuleButton` | `primary, secondary, ghost, danger` × `s, m, l` × `idle, loading, disabled` |
| `CM-035` | `PlaqueButton` | the sheet's own plaque: title + subtitle, `locked` |
| `CM-040` | `Chip` | `neutral, gold, teal, ruby` × `on/off` |
| `CM-050` | `Pill` | `capsule` shape for filters and quick amounts |
| `CM-060` | `Badge` | `vip, level, tier, live, new` |
| `CM-070` | `Panel` | `plain, art, glass` (the money sheet's glass) |
| `CM-080` | `Field` | `text, handle, code, amount, address` × `idle, focus, error, ok, busy` |
| `CM-090` | `MoneyBar` | `coin, tether` × `normal, adding` (the `+` opens `OV-021/022`) |
| `CM-100` | `PanelArt` | draws a kit panel from its sheet box (svg, same numbers as the web) |
| `CM-110` | `Dots` | `count, index` |
| `CM-111` | `Chevron` | `dir: prev \| next` |
| `CM-120` | `GoldHairline` | `full, inset` |
| `CM-130` | `AvatarMedallion` | `photo, initial, empty` × `s, m, l` |
| `CM-140` | `ProgressPill` | `value, max, tone` |
| `CM-150` | `Icon` | the kit's own glyph set (never an emoji, never a borrowed suit) |
| `CM-160` | `Sparkle` | the banner's little star, the result's win burst |
| `CM-170` | `ClockRing` | the felt's countdown, `value, max, urgent` |
| `CM-180` | `EmptyState` | `art, title, line, action` |
| `CM-190` | `Skeleton` | `row, tile, card` — only while a first load is running |
| `CM-200` | `KeyboardAvoider` | keeps a field and its button above the keyboard |
| `CM-210` | `NumberText` | Persian digits, `ltr` for amounts, tabular figures |

## 7. Tokens (`TH-`) and assets (`AS-`)

* `TH-100 palette` — the house colours as named scales: `emerald.900…400`, `gold.100…700`,
  `cream`, `jewel.teal/navy/ruby/slate/blue/green`, `navy.900/800/700` (the panels),
  `ink.1/2/3`, `danger`, `positive`.
* `TH-200 metal` — the gold gradient stops (`#FFFAE9 → #F3DC9E → #D9AE55 → #A8762A → #7A5216`),
  used by every rim, ribbon and hairline so the metal never drifts.
* `TH-210 space` — `u(1…)` = `1/100` of the stage width, so spacing is the same fraction of the
  sheet everywhere; plus the sheet's own numbers where the art demands them.
* `TH-220 type` — Vazirmatn Regular/Medium/Bold; scale `caption 12 · body 14 · label 16 ·
  title 20 · display 28 · hero 34` (stage-relative), line heights per script.
* `TH-230 radius / TH-240 z` — `z.screen 100 · z.hud 200 · z.overlay 600 · z.toast 900`.
* `TH-250 motion` — `fast 120ms · base 200ms · slow 320ms`, easings named `enter/exit/press/spin`.
* `TH-260 stage` — `stage: 2.1674`, `sheet: {w: 756, h: 1344}`, `maxWidth: 460`.
* `AS-110…` — the kits by screen: `ui-g` gate, `ui-h` home/lobby, `ui-s` room list,
  `ui-m` matchmaking, `ui-t` felt, `ui-miz` the felt's second kit, `cards`, `fonts`, avatars,
  league emblems, `gem` ornaments. Each kit keeps its `kit*.txt`, converted once into a typed
  `kits/<kit>.ts` so a component asks for `kits.h.p1` and never for a magic string.

## 8. Platform, build, and what "separate from the logic" costs

* **Expo (managed) + TypeScript strict**, one codebase: `expo start` for the dev client,
  `npm run ui:web` for the PWA, `eas build -p android --profile preview` for an APK,
  `eas build -p ios` for TestFlight (a free Apple account is needed for a device build).
* Libraries the kit is allowed: `react-native-svg` (the panels — the *same* svg the web uses),
  `expo-linear-gradient`, `expo-font`, `expo-haptics`, `expo-localization`, `expo-camera`
  (staked tables), `expo-video`/`expo-av` (the ad), `react-native-reanimated` +
  `react-native-gesture-handler` (the carousel, the sheet, the card lift), `@react-navigation/native`
  + `native-stack` (routes only, in `src/app`), `react-native-safe-area-context`.
* **RTL**: `I18nManager.allowRTL(true)` + `forceRTL(true)` once, at first launch, with a reload;
  plus `writingDirection:'rtl'` per text and `row-reverse` where a row is not art. The art is
  placed by absolute left/top fractions, so RTL never mirrors it.
* **Digits**: Persian (۰-۹) everywhere through `CM-210 NumberText`; amounts stay `ltr` inside.
* **Build order for the UI** (each step ends with a screenshot in `docs/ui/`, same size as the
  reference): tokens → stage + shell → gate → lobby → sheets/tab screens → rooms → matchmaking →
  felt → the overlays of the felt.
* **The gallery**: `src/app/__gallery__/` renders every `CM-*` and every `S-*`/`OV-*` with fixture
  vms (a "kitchen sink" route, dev-only). A component that has no fixture in the gallery is not
  finished — that is how the kit stays honest without the backend running.

## 9. Open decisions (the ones I need from the owner)

| # | decision | options |
| --- | --- | --- |
| 1 | where the app lives | `apps/ui` (reserved in `package.json`) — or a `packages/ui-native` kit + `apps/mobile` shell |
| 2 | first screen to build | gate → handle → lobby (the art the owner just approved) · or the felt |
| 3 | non-2.167 phones | `fit` (letterbox, exact composition — my recommendation) · `stretch` (what the web does today) · `cover` |
| 4 | art exports | ship today's 1x cuts · or generate `@2x/@3x` from the sheets (sharper on a 3x phone) |
| 5 | data now | fixture vms in the gallery only · or wire the real API in parallel |
| 6 | Persian strings | keys + `fa.ts` (so English is possible later) · or literal Persian inside the kit |
