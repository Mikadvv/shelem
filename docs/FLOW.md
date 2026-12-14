# FLOW — who the user is, what they see, and in what order

Written before the screens were touched, on purpose: the owner's complaint was not
that a screen looked wrong, it was that **there was no logic to walk through**
(«فلو برای بازی اصلا منطق نداره»). So this document first describes what the app
does today, then what is wrong with it, then the flow it should have. The screens
are then built to match the last section and nothing else.

## 1. What the app does today (the honest version)

```
open the app
  → the home screen, drawn as a lobby
      • coins and USDT in the header          ← for a GUEST, who has no account
      • «ورود با جیمیل» card sitting above the game buttons
      • five start buttons
      • a bottom sheet with five tabs, and a bottom bar that switches fragments
  → press a button → POST /api/rooms/... → the felt takes over
  → play → the pot settles → the result card appears in the lobby
```

## 2. What is wrong with it

1. **Money is shown before there is an account.** A guest has a wallet account in
   the harness because the harness gave it one, but that is an implementation detail
   leaking into the product: a person who has not signed in must not be shown a
   balance, because it is not theirs and it will not survive their first sign-in on
   another device.
2. **There is no first screen.** The lobby *is* the app: identity, money, market,
   premium and five ways to play all compete at once. Nothing says "start here".
3. **No landing after sign-in.** The sign-in card re-renders in place. A new player
   is never told to pick a handle, never told what the handle is for, and never
   lands anywhere: they are simply back in the wall of buttons.
4. **Two navigation systems for one app.** The bottom bar switches fragments; the
   bottom sheet opens over them for money flows. A player learns one and is surprised
   by the other.
5. **The real game is buried.** The leagues — the only place a match is played for
   coins against other people — sit as a list of rows under a private-table panel,
   below the fold, on a screen whose first two buttons are a practice game and a
   friend's table.
6. **Guests can press everything.** Every staked button is live for a guest, so the
   first thing a new player meets is a refusal from the wallet.

## 3. The flow it should have

One rule decides the whole shape: **identity comes first, because everything else
hangs off it.** Money belongs to an account; a seat at a staked table belongs to an
account; a friend is an account. So the app cannot show money, leagues or friends
before it knows who is asking.

```
1. GATE  (nothing else is visible)
   ├─ «ورود با جیمیل»            → 2
   └─ «بازی مهمان (تمرین)»        → 4, practice only, no balances anywhere

2. HANDLE  (only on the first sign-in)
   • choose @handle, checked as you type
   • states the rules (۳–۲۰ نویسه، لاتین، هفتهای یکبار تغییر)
   • one button: «شروع»  → 3

3. HOME — the middle tab, and the only screen a signed-in player needs
   • header: @handle · coins · (tether, smaller — it is not what you play with)
   • «لیگها» — the carousel, because this is where games are
   • «بازی با دوستان» — one row: a code, or your code
   • «تمرین» — one row, plainly a practice game
   • your table, if you are sitting at one
   • the last result, if there was one
   → press a league → ENTRY (the stake is stated, the pot and the prize are stated)
   → «ورود به لیگ» → the felt

4. THE FELT — the game, nothing but the game
   • the clock counts down out loud (7s a card, 10s the kitty)
   • the pot is on the table
   → the hand ends → 5

5. RESULT — a card over the felt: who won, what the pot was, what you gained or lost
   • «بازی دوباره» (the same league)  → 3
   • «بازگشت به خانه»                  → 3

6. THE OTHER TABS — reachable from anywhere, never required
   کیف پول (balance, buy, withdraw, transfer, statement)
   مارکت (the coin book)
   فریمیوم (wheel, ads, referral)
   حساب (profile, handle, friends, invite link, sign out)

GUEST RULES
   • no balances are shown anywhere
   • practice is playable; every staked control asks to sign in, in place,
     and the sign-in finishes into the screen the guest was already looking at
   • signing in keeps whatever the guest earned: the guest balance is claimed by
     the account that signs in
```

## 4. What follows from the flow, screen by screen

| Screen | What it may show | What it must not |
|---|---|---|
| Gate | the promise (joining gift), sign-in, guest practice | balances, leagues, friends, the market |
| Handle | the handle field and its rules | anything else |
| Home | your handle, your coins, the leagues, your table, your last result | the market, the premium wheels, the statement |
| Felt | the table, the pot, the clock | navigation, money flows |
| Result | the hand's numbers and two ways on | new flows |
| Tabs | their own subject | a second way to play |

## 5. Colour and controls

The palette is the owner's: **modern, pastel where it can be, cheerful, with a
mandarin accent** — the orange of the fruit, which is warm without being the
red-carpet gold the table already uses. The table keeps its carpet and chrome
(it is the game's own identity); the app around it is where the palette lives.

Controls stop filling the screen: a button is as wide as its content needs and no
wider, rows carry three or four at a time, and a full-width button is reserved for
the one decision a screen is asking for (sign in, deal me in, confirm).
