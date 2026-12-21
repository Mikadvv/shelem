# PLAN — the customisation round (سلطان شلم's polish, our own soul)

The owner's brief, in one line: **the same flow and the same level of detail as
سلطان شلم, but nothing of its look — our own palette, our own elements, our own
animations, and a first screen that is a login page.** This is the plan; the work
is done step by step below it, in the order written.

## 0. What the reference actually does (from the 19 screenshots)

Read off the screens so the list is concrete, not "make it pretty":

| Where | What سلطان شلم does |
|---|---|
| Header | avatar + level badge, name, coin pill, VIP pill, recharge button, menu |
| Lobby | "best supporter" panel, "حال و پال" status panel, then a ladder of glossy green/blue buttons, side tiles (گردونه، کارتپاس، تماشای تبلیغ، آواتارها), a trophy bar, a 5-slot bottom bar with the middle one lit |
| Table | patterned carpet, a fan ornament at the top, four gold portrait frames with a label and a card count, four face-down kitty cards in the middle, the hand fanned at the bottom with the player's own portrait centred, a designed card back |
| Bid | an ornate panel: a big number, round +/− buttons, a «شلم» toggle, «تایید» and «پاس» |
| Settings | segmented controls (درجهٔ سختی، جوکر، امتیاز نهایی) with round icons, a VIP note, and two start buttons (۵۰ / ۱۰۰) |
| Throughout | gold frames, gloss, small badges, RTL, dense but ordered, and an animation on almost every state change |

What we take from it: the **layout grammar** (header → hero panel → ladder of big
buttons → side tiles → lit centre slot; table with framed seats and a fan
ornament), and the **density of decoration**. What we do not take: the red carpet,
the gold, the flat green buttons, the portraits, the type.

## 1. Flow: login first

```
1 LOGIN  — the app's first screen, and the only one until there is an account
     • «ورود با جیمیل»  (Google, as built)
     • «ادامه بهعنوان مهمان» → practice only, no money, no leagues
2 PROFILE — collected on the login screen itself, one scroll:
     • display name (اسم نمایشی) — editable, default from Google
     • unique handle @id — claimed once (built)
     • wallet address — the TRC-20 address payouts go to (built in the wallet;
       shown and editable here)
     • referral link — our own link with the player's code, copy/share
     • score / points — level, XP, wins, and the league they sit in
     • game history — the last hands: league, stake, result, ± coins, date
   → «شروع بازی» is the only way on
3 LOBBY — سلطان شلم's grammar, our skin:
     • header: avatar + level, name, coins, VIP/league pill, menu
     • hero: «بهترین حامی امروز» (our own weekly board) and the player's own
       status panel (league, points, next reward)
     • ladder: بازی آنلاین (لیگها) · بازی خصوصی با دوستان · بازی آفلاین ·
       ادامهٔ بازی قبلی — each with its own illustration
     • side tiles: گردونهٔ شانس · جوایز · تماشای تبلیغ · آواتارها · فروشگاه سکه
     • bottom bar: رتبهبندی · میز · خانه (lit) · گفتوگو · پروفایل
4 TABLE — the felt, with the camera and microphone on (below)
5 RESULT — the hand's numbers, «بازی دوباره» / «خانه»
```

## 2. Theme system (everything changeable, nothing plain)

A theme is a **set of assets + one palette**, chosen in حساب → «شخصیسازی»:

- **palette**: one of the approved boards (below), applied to the whole app
- **felt (زمینه)**: ≥3 designs, swappable, including a plain "tournament green"
- **card back (پشت برگ)**: ≥4 designs + "use my own image" (upload)
- **avatar frame**: gold / mint / crown / legendary
- **table ornament**: the fan, the lamp, or none
- **animation level**: full / calm / off (accessibility, and older phones)

Stored per player (`theme` in the player record), applied at boot before paint, so
there is no flash of the wrong theme.

## 3. "Everything has soul" — the element language

No plain rectangles. One vocabulary, used everywhere:

- **3D depth**: two-layer gradients, a 1px inner highlight, a soft outer shadow, a
  slight scale on press (`.el` in the stylesheet) — applied to buttons, cards,
  tiles, pills and panels.
- **Motion**: every state change animates. Shared timings: 120 ms for a press,
  240 ms for an entrance, 420 ms for a page/section change, 900 ms for a hero
  flourish. Card deal, trick collect, pot fly to the winner, clock pulse, win
  confetti, coin count-up, tab switch slide.
- **Ornament**: each big surface gets a corner flourish and an inner border, drawn
  as SVG so it scales and re-colours with the palette.
- **Iconography**: our own set (an SVG sprite), not emoji.

## 4. Camera and microphone at a staked table

- A staked table (league or friends') requires **camera + microphone**; practice
  does not.
- **Selfie camera only** (`facingMode: "user"`), requested on entry with a clear
  Persian prompt; refusing means the seat is not taken (no silent downgrade).
- Each seat shows a small live video badge next to the portrait; the video is
  muted locally (nobody wants to hear themselves), with a mute control.
- The stream never leaves the client until the realtime media layer (WebRTC) lands;
  for now it is local, on the seat, as the liveness/honesty signal it will become.
- The server records `cameraAt`/`micAt` per seat, so a table can see that everybody
  met the requirement (doc 03's camera gate, v1).

## 5. Palette: three boards to choose from

Three directions, all built from the same eleven slots (so switching is a skin,
not a redesign). The chosen one becomes `--m-*` and every element in section 3
re-colours from it.

| | A — «ماندارین» (warm) | B — «فیروزه» (cool) | C — «یلدا» (jewel) |
|---|---|---|---|
| ground | cream `#FFF6EA` → peach `#FFE6CF` | `#EAF7F5` → `#CFEDE8` | `#F3EEFF` → `#E0D7FA` |
| primary | mandarin `#FF9A3C` | teal `#17A398` | violet `#7C5CFF` |
| primary dark | `#E2761B` | `#0E7C74` | `#5A3FE0` |
| secondary | coral `#FF6B6B` | copper `#E08A4E` | rose `#FF6FA5` |
| positive | mint `#7FD7AE` | mint `#5ED0A5` | mint `#6FCF97` |
| info | sky `#8FC8FF` | aqua `#6FC3DF` | periwinkle `#8FA8FF` |
| accent | lilac `#C3B6FF` | sand `#F2C14E` | gold `#FFC65C` |
| ink | `#2C1D15` | `#0F2E2C` | `#241A3A` |
| ink soft | `#7D6252` | `#4B6F6B` | `#6B5B8A` |
| card surface | `#FFFDF9` | `#F7FFFE` | `#FCFAFF` |
| table felt | deep red carpet (keep) | deep teal felt | deep plum felt |

Boards are generated as images and shown to the owner; the choice is theirs, and
the felt is chosen with the palette rather than separately (the four seat frames
and the card back follow it).

## 6. The backlog that is still open (from earlier requests)

Carried into the steps below, not forgotten:

1. **[JOKER]** 54-card deck, max bid 200, six-card kitty with its own 10 s clock,
   jokers as the highest trump, and the engine tests for all of it.
2. **[TIMERS]** built (7 s a card, 10 s the kitty, three audible ticks) — the
   joker kitty needs the six-card variant wired to the same clock.
3. **[CONTACTS]** built in the backend and shown in حساب — still to do: the friend
   list on the lobby, presence ("آنلاین"), and inviting by share sheet.
4. **[REFERRAL LINK]** the link exists and is copyable; still to do: a real deep
   link (`?ref=CODE`) that pre-fills the signup, and the reward when it is used.
5. **[SOUND]** only the clock tick exists; the rest of the sound design (deal,
   trick, win, pot) is part of this round's element work.
6. **[CAMERA/MIC]** section 4.
7. **[FELT POLISH]** the collect animation and piles exist; the reference's framed
   seats with name ribbons, the kitty pile in the middle and the fan ornament are
   what section 3 adds on top.

## 7. Steps, in order

1. **Palette approval** (this round): three boards, owner picks one. ✅ generated
2. **Theme plumbing**: `theme` on the player record, `--m-*` on the root, the
   element/3D/animation vocabulary in CSS, the SVG sprite.
3. **Login + profile screen**: everything in section 1 step 2, on the login screen.
4. **Lobby rebuilt** in the reference's grammar with our skin (header, hero, ladder,
   tiles, five-slot bar).
5. **Table dressed**: framed seats, ribbons, kitty pile, fan ornament, card-back and
   felt from the theme, plus the deal/collect/pot animations.
6. **Camera + microphone** at staked tables.
7. **Joker ruleset** end to end (engine, clock, UI).
8. **History and points**: the profile's game history from the ledger, the level/XP
   rules, the weekly supporter board.
9. **Sound design** beyond the clock.
10. **Friend list on the lobby** + presence + `?ref=` deep link.

Each step ends the same way as every step so far: tests green, verified in the
browser with no console errors, screenshots in `docs/screens/`, README/PLAN
updated, committed.
