# لایو شلم — the rebuild playbook (binding)

The owner handed over a set of design sheets and the instruction is literal: **the app must
be built to those sheets, element by element.** «طرح هایی که من بهت دادم رو دقیق دقیق بررسی کن
من همه جزییات رو میخوام این جوری باشه … دقیقا همین باشه». This file is the contract for that
rebuild; where it disagrees with `docs/STYLE.md`, this file wins (`STYLE.md` is superseded).

## 0. The rules that were actually asked for

1. **Copy the sheets.** Same elements, same order, same proportions, same decorations. A screen
   that only shares the *palette* with the sheet is a failed screen.
2. **The brand is the owner's:** «لایو شلم» / «SHELEM LIVE» with the owner's own logo art. Never
   «شلم رویال», never «سلطان شلم».
3. **Backgrounds fit the screen** («فقط بکگراند را فیت تو اسکرین میتونی بکنی») — the ground is
   stretched to the stage, and **the sheet's own coordinate system is stretched with it**: a piece
   is placed *and* sized by the sheet's own fractions in both axes (`sheetPx / 756` across,
   `sheetPx / 1344` down), so a panel the sheet draws, the piece the sheet cuts and the ground the
   sheet carries all move as one picture. On a 430×932 phone that stretches a cut 1.2193× down and
   nothing across; on a 9:16 phone (430×764) the factor is 1.000 and every box is exact. This is the
   amended rule — see §2.2 for why the earlier "aspect-ratio only" reading was abandoned for the
   lobby panels.
4. Dynamic Persian text goes into the **empty** plaques / panels / trays of the art; text that is
   baked into a supplied cut stays exactly as supplied.

## 1. The sheets (read them, do not guess)

The authority is `D:\shelem\استایل جدید\` (not web-served). Sheets are **756×1344 RGBA with a
real transparent background**, which is why a plain `Image.crop` gives clean alpha.

| file | screen | kit |
| --- | --- | --- |
| `seprated items - Copy.psd` (+ the other `.psd`) | the owner's own separated layers — the final authority for anything they redrew | `D:\shelem\.psd-out2\` dumps |
| `Gemini_Generated_Image (8).png` | **lobby / home** | `web/assets/ui-h/` |
| `Gemini_Generated_Image (9).png` | **table select / room list** | `web/assets/ui-s/` |
| `Gemini_Generated_Image (10).png` | **matchmaking** | `web/assets/ui-m/` |
| `Gemini_Generated_Image (7).png` + `(1).jpeg` | **in-game table + felt** | `web/assets/ui-t/` |
| `Gemini_Generated_Image (1)…(6).png` | logo / gate / chrome pieces | `web/assets/ui-g/`, `web/assets/ui/` |
| card sheets | 57 card faces | `web/assets/cards/` |

Older `mock-*.jpg` (the «شلم رویال» generation) are **rejected** and now park in `docs/ref/` as
history only. Do not build from them.

## 2. How a screen is built (the only method that has worked)

1. **Cut** each element out of the sheet at its exact box with a cutter in `tools/`
   (`cut-kit8.py` → `ui-h`, `cut-kit-s.py` → `ui-s`, `cut-kit-m.py` → `ui-m`,
   `cut-kit-table.py` → `ui-t`, `cut-banner.py` → the lobby's league slate). Each cutter writes a
   `kit*.txt` listing every box and its fractions. Measure boxes by scanning for fully transparent
   separator bands — never eyeball them, never let a cut grab its neighbour.
2. **Place** each cut back with the sheet's own geometry: `left`/`width` as a percentage of the
   stage width, `top`/`height` as a percentage of the stage height (or `calc(var(--W) * f)` across
   and `calc(var(--Y) * f)` down, where `--Y:calc(var(--W) * var(--stage))` is the stage height).
   `background-size:100% 100%`, `background-color:transparent`, `background-repeat:no-repeat`,
   `background-position:center`. Fraction = `sheetPx / 756` for x/width, `sheetPx / 1344` for y in
   *both* the position and the size, so the two denominators never mix inside one piece.
   **Amended (lobby restyle):** this file used to forbid a percentage `height` and to make every
   piece keep its own `aspect-ratio`, which sized the art by the width scale while its top was a
   fraction of the height — the two scales disagreed by the phone's own 1.2193, so the plaques came
   out 18 % short of the mock-up and the gaps between them grew while the panel above them did not.
   The owner's instruction is the mock-up itself («دقیقا همین باشه», «فاصله بابل‌ها رو هم مثه عکس
   ایجاد کن که هارمونی رعایت بشه»), and the mock-up's rhythm — including the way a plaque's glow
   overlaps the row above it — only survives if positions and sizes use one scale each. The cost is
   named plainly: cut art is stretched 1.2193× vertically on a 2.167 phone.
3. **Ground** is the one cover-fit element: `background:url(...) center center/100% 100% no-repeat`.
   Where the sheet carries a usable ground, a plate cut from it is used; where it does not — sheet 10
   is RGBA whose RGB under the transparent pixels is flat ambient grey, so there is **no** ground in
   it — the family ground `ui-t/t-ground-sheet.jpg` (756×1344, the same plate family as the sheets)
   is cover-fitted and a translucent wash (`linear-gradient` dusk, ≈34–56 % ink) lays over it so the
   floats read as one scene.
4. **Text** is a `<span>` positioned in percent *of its art piece*, right-aligned, RTL, cream on
   green, `nf()` for ۰-۹ digits.
5. **Verify at phone width** (§8) and iterate: render → look → fix.

Why fractions and not "fit the whole sheet to the screen": the phone is 430×932 (aspect 2.167) and
the sheets are 756×1344 (1.778). Cover-fitting a whole sheet crops ~47 px per side and cuts real
elements off (it killed the lobby medallion and the nav cup). With per-element fractions nothing is
ever cropped. What *does* happen on a phone taller than the sheet is a stretch down the length, and
the lobby now lets the whole sheet take it together — art, panels, captions and all — because the
owner's reference is a composition, and a composition that is stretched as one piece still reads as
the reference, while one whose rows are stretched and whose art is not reads as the rows drifting
apart. On a 9:16 phone the question does not arise at all.

## 3. What is cut and ready

| folder | screen | contents |
| --- | --- | --- |
| `web/assets/ui-h/` | lobby | `h-plate` (ground), `h-medal`, `h-bar-coin`, `h-bar-teth`, `h-ic-gear/menu/bell`, `h-p1..p4` (plaques + the free-coin tray), `h-wheel`, `h-q1..q3`, `h-nav-1..5`, `h-banner` (the league slate, cut from the reference mock-up at x 100…655, y 191…319 with the example wording interpolated out), `kit8.txt` |
| `web/assets/ui-s/` | table select | see `kit-s.txt` (built by the table-select pass) |
| `web/assets/ui-m/` | matchmaking | `m-badge`, `m-header`, `m-back`, `m-ring` (wood ring + four seats + card fan), `m-invite`, `m-chatbar`, `m-leave`, `m-send`, `kit-m.txt` |
| `web/assets/ui-t/` | table | 24 cuts + `t-ground.jpg`, `kit-t.txt` |
| `web/assets/ui-g/` | gate | gate kit |
| `web/assets/ui/` | shared chrome | ~130 generic pieces (`frame-*`, `plate-*`, `ribbon-*`, `icon-*`, `btn-*`, `bar-*`) — still fine for a piece the new sheets do not cover |
| `web/assets/cards/` | cards | 57 faces 91×133 (`heart-k.png`, `spade-10.png`, `back-red.png`, …) |
| `web/assets/game/`, `web/assets/gem/` | in-game felt textures and gems | |

Ground plates: `ui-h/h-plate.png` (grey stone, lobby), `ui-t/t-ground.jpg` (cream felt, table).

## 4. Tokens (`board.js` paints these on `:root`)

```
ground      --app-1 --app-2 --app-3
panel       --p-1 --p-2 --p-3
felt        --f-a --f-b --f-c --f-line --f-line-soft --f-glow --f-orn --f-orn-hi --f-orn-lo
metal       --gold --gold-hi --gold-dark --gold-rgb --gold-line --on-gold
text        --tx-1 --tx-2 --tx-3
states      --ok-1..3 --on-ok --ok-line / --no-1 --no-2 --on-no --no-line / --urgent
```

Sizing: every length is a multiple of `--W` (`--W: min(460px, 100vw, 100dvh / 2.1674)` — the stage is
a 430×932 phone's aspect, so on a short wide window the height is the binding limit), never a bare px.
Two traps that cost a rebuild each: a percentage inside a custom property is resolved against the
containing block of the property it is substituted into, so `--S: min(100%, …)` used in both a `width`
and a `height` gave a correct width and a zero height (the table-select stage came up empty) — keep
`--S` percentage-free, it is the lobby's own `--W` (the table sheet is a 756×1344 sheet at the same
scale); and `100vw` is the viewport, not the column the app is centred in, so it overflows there.
Sheet metal, if a gradient is needed rather than the flat token:
`linear-gradient(180deg,#FFFAE9 0%,#F3DC9E 18%,#D9AE55 50%,#A8762A 78%,#7A5216 100%)`.

## 5. Text that is baked in

Some supplied cuts carry Persian words. Use them **only** for that exact label; anything dynamic
goes into the empty equivalent (`plaque-wood`, `frame-plate-green`, `ribbon-lg`, `panel-sm-a/b`,
`tray-a/b`, `plate-gem`, the empty green capsules on the table-select panels, the empty navy name
plates on the matchmaking ring).

## 6. The screens, as the sheets show them

**Gate** (`ui-g`): emerald damask page, the owner's logo, one gold ribbon «لایو شلم» +
«SHELEM LIVE», the Google capsule, the guest link, corner brackets. Centred, never taller than
the screen.

**Lobby** (sheet 8, `ui-h`, restyled to `Gemini_Generated_Image_gm1n3wgm1n3wgm1n (2).jpeg`): a navy
**status panel** across the top, the full width of the sheet (x 0…755, y 0…155) with the gold
hairline under it (y 156…161) and the one seam the sheet cuts from its top edge down to that
hairline (322,0 → 255,157 — the owner's «خم») — drawn as one SVG in the sheet's coordinates, with
the medallion avatar + the player's name and handle, the gold coin bar and teal `₮` bar (each with
a `+`) and the gear / hamburger / bell standing on it. Under the panel: the **league banner**
(gold-framed slate, tether token + cards left, trophy + cards right, chevrons on the stone either
side and three dots beneath) carrying the richest league's own name and prize out of `/api/rooms`;
then the **three plaques** (online game 4-player / league / private table) with the writing in
their empty half; the **wheel** with its «گردونه شانس» caption and the **سکه رایگان (تماشای
تبلیغات)** tray beside it; then the **three shortcut tiles** with their captions under them
(مارکت تتر و سکه / دعوت و رفال · هدیه سکه / چت و دوستان); and the **bottom sheet** — a navy plate
from sheet y 1233 to the foot of the sheet with its gold hairline on top and a lighter well behind
the middle slot, five marks (لیگها / مارکت · فروشگاه / خانه / دوستان و چت / صندوق جوایز), each
with its own caption and the middle one lit.

**The panel's writing** is not art but it is placed off the art all the same: the sheet starts both
amounts at x 394 of the coin bar's 333…588 — its token takes the left .22 — so they are left-anchored
at .236 of the bar, never centred or right-aligned, and the sheet's example is 24px of drawn height
for the coin line and 20px for the tether's. Money is grouped in threes with a comma and the tether
carries its code after two places («۲۰.۰۰ USDT»), which is the `money()` / `usdt()` pair in the page:
`nf()` only turns digits Persian, so the grouping is done on the number first. Ours is set at .0420
and .0385 of `--W` rather than the sheet's full height, because the sheet's display face is condensed
and this one is not: at full height the reference's own nine-glyph ۱,۲۴۵,۰۰۰ would run into the art's
`+` mark and be ellipsised. What the sheet's layout asks for — start at the token's shoulder, stop
well short of the mark — is kept, and the height gives way to it. Level, XP and VIP have no number in
the API; they are the one demo value on the screen (`DEMO_WHO`) and the slot for the real one is
`me.level` / `me.xp` / `me.xpMax` / `me.vip`.

**Table select** (sheet 9, `ui-s`): back chevron top-left; coin + `₮` bars top-right; the wide
gold/green lozenge with two tabs; two navy pills (key+padlock, padlock); four gold-framed panels
(emerald / amber / teal / dark red), each with a top-right notch, two inset trays with a coin or
`₮` glyph, a three-avatar people capsule, and an empty green capsule button.

**Matchmaking** (sheet 10, `ui-m`): laurel-cup tile top-left; navy banner across the top with
progress dots and a round gold back chevron; the big wooden ring with emerald felt, gold compass
ornament, three-ace fan and four seats (top and right empty with a silhouette / magnifier and a
gold glow arc, left a filled player with a green check capsule, bottom the ornate own-seat frame
with a shield); below the ring the navy invite bar, the steel chat bar, the red undo pill
(leave) and the gold chat pill.

> **Which door opens it.** A room that has not dealt yet *is* the matchmaking screen — you are
> sitting at a table, not playing a hand. `enterRoom(payload)` is the single door every sit-door
> goes through: `payload.mine.state === "waiting"` ⇒ this screen, anything else ⇒ the felt
> (`enterTable()`). All of them call it: `[data-table-sit]`, `[data-room-create]`, «ورود با کد
> دعوت» (`join`), «میز من» and the plaque doors (`startAction`, including `private`). The screen
> then owns the room: it re-reads `/api/rooms` every 1.2 s and moves the player to the felt the
> moment the server says `running`, closes itself if the room is gone, and `#mBack` / the red pill
> both mean *leave the table*. «شروع با رباتها» on the lobby strip is a separate, explicit door.

**In-game table** (sheet 7, `ui-t`): cream felt ground; 2×2 beige icon buttons top-left; green
info card top-centre; coin + USD chips top-right; four seats (top / left / right / own) with
round avatars and name plaques; the trick in the middle; the two large green action buttons; the
own hand fan along the bottom; the message bar + four round icons at the very bottom.

## 7. Hard constraints (a build that breaks one is not done)

* **Keep the app's behaviour.** Every element `id` and `data-*` the existing script reads must
  survive; the flows stay: gate → handle → lobby → table select → matchmaking → table → result,
  and the tabs کیف پول / مارکت / فریمیوم / حساب. Restyle and re-lay-out; do not delete logic.
* No framework, no inline base64, no font download; CSS + the existing vanilla JS only.
* Text RTL, Persian, cream on green / dark gold on gold. Digits as ۰-۹ (`nf()` helper exists).
* No `title=` attributes on UI elements.
* Every screen must be checked **visually** at phone width before it is called done.

## 8. How to see your work (this is the only recipe that renders the truth)

The dev server is already running: `http://127.0.0.1:8099/` — `home.html` is the lobby (and the
gate, and the table-select and matchmaking overlays), `table.html` is the felt; both are read
from disk on every request, so save and reload. **Never restart it, never build a second one.**

`bcdp_screenshot` returns a stale 666×924 surface and is useless here. Use `bcdp_script` with an
explicit device-metrics override and a clipped capture:

```js
const fs = await import('node:fs');
await page.reload();
await cdp('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2,
  mobile: true, screenOrientation: { angle: 0, type: 'portraitPrimary' } });
await page.waitForTimeout(900);
await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 215, y: 925, button: 'none' }); // park the pointer
const shot = await cdp('Page.captureScreenshot', { format: 'png',
  clip: { x: 0, y: 0, width: 430, height: 932, scale: 2 } });
fs.writeFileSync('D:/shelem/docs/screens/x.png', Buffer.from(shot.data, 'base64'));
```

The saved file is 4× CSS (CSS px = image px / 4). The override is lost on every reload — re-apply
it after each one. Then `read_image` the PNG and put it beside the sheet with Pillow
(`tools/cmp8.py` does exactly that) before deciding a screen is right. Console errors are bugs:
listen with `Log.enable` / `Runtime.exceptionThrown` or check `window.onerror` output.

Helpful tools: `tools/xygrid.py` (grid over a sheet for measuring), `tools/shotcrop.py` (crop a
phone screenshot in CSS coordinates), `tools/contact.py` / `contact-m.py` (contact sheet of a kit
on magenta, to prove no cut is clipped).

## 9. Evidence

`docs/screens/` holds the phone-width renders, the sheet-vs-live comparisons (`cmp-*.png`) and the
kit contact sheets (`z-*.png`). The current four-screen set, all captured at 430×932 CSS with the
recipe in §8:

| file | screen |
| --- | --- |
| `lobby-phone-1.png` | lobby / home (sheet 8) |
| `lobby-strip.png` | the lobby's live room strip, close up (see the note below) |
| `s-phone-1.png` | table select (sheet 9) |
| `mm-phone-1.png` | matchmaking, a real waiting room (sheet 10) |
| `felt-phone-1.png` | the felt in play (sheet 7) |

**The live strip.** The three fields of the lobby's «میز شما …» strip are live text in a bar whose
cells are drawn art, so they are sized in `--W` units (`.hlive .hr-table{font-size:calc(var(--W)*.0314)}`)
and never wrap: at 430 px the line is 13.5 px and fits with 17 px to spare, at 360 px it is 11.3 px and
fits too. A fixed px size here painted the three fields over one another as soon as the room was
`running` *and* had a code.

**No scrollbar, anywhere.** This is a phone app: no surface may paint a scroll bar. `home.html` and
`table.html` each open their stylesheet with the `*{scrollbar-width:none}` / `*::-webkit-scrollbar`
block, and every scroller additionally carries `overscroll-behavior:contain` so the wheel or a flick
cannot hand the scroll to the page underneath. Verify with the probe in the note above: a throwaway
element with `overflow-y:scroll` must report `offsetWidth === clientWidth`.

**The profile screen (sheet 11).** The mock is `استایل جدید/Gemini_Generated_Image_i7sr0qi7sr0qi7sr.jpeg`
and it is the composition authority; `assets/ui-p/kit-p.txt` is the element authority. Its plates run
`x 36..720`, so the stage is padded `36` aside and a card is 684 wide — 36 was 4 at first and every
card was consequently too wide. Card bands measured off the mock and matched in the live render at
430×932 (sheet px): hero 0/305, wallet 321/194, game 532/319, medals 867/165, friends 1048/105,
tag 1171, dock 100 (its buttons 70 and 65, not the wallet's 67 — the dock is shorter than the wallet).
The game card carries **two rows of four cells**, as the mock does; four cells left a hole. The level
band is the hero's last row (`.pf-level-in`), never a separate card.

One trap on that screen: while the profile is up, the lobby's own `.hpane` is still a sibling in the
layout, and switching `data-screen` changes its height — the browser's scroll anchoring then dragged
its rows (the league banner) up over the profile's hero. `.hpane` now sets `overflow-anchor:none` and
`openProfile()` parks its `scrollTop` at 0.

## 10. The alpha law (a white ground under the art)

A cut piece must never carry a ground. Two ways it happens, and both are the owner's "white
background shows under the icons and the buttons":

1. **A crop rectangle a few pixels too large** keeps pixels of the sheet's own ground. If the sheet
   was a JPEG with a white ground, those pixels are opaque white. The cut for the profile screen has
   to take its rectangles from the transparent PNG, never from a JPEG of the same art.
2. **A colour hidden under a zero alpha.** An RGBA pixel with `alpha = 0` has no visible colour, so
   nothing complains — but the colour is still in the file. Scale the piece down (an `89×90` flourish
   drawn 45 px wide) and the resampler mixes that hidden white into the neighbouring art: a pale rim
   around every ornament, icon and button. This was widespread in the lobby and table kits: 416 files
   held ~6 M such pixels.

The law, then: **`alpha = 0` implies `r = g = b = 0`**, in every piece, in every kit, with no
exceptions. `tools/clean-alpha.py` enforces it over the whole asset tree (it only rewrites a file it
actually changed), `tools/asset-alpha-audit.py` reports any piece that still carries white under
alpha, and `tools/cut-profile.py` clears the ground at the sheet before it crops. Audit the tree
after adding any kit. The only whites that may remain are whites the *art itself* has: the Google
button's face, the playing cards' faces, the flag of Iran.

**The profile's ground.** The screen's background is the owner's own plate,
`استایل جدید/Gemini_Generated_Image_77mjwu77mjwu77mj.jpeg` (756×1344, teal at the head and navy at
the foot, its corner ornaments inside the picture), served as `pf-bg.jpg`. It is the screen's shape,
so it is drawn 1:1. The header and the dock are **not** opaque plates over it: reading the mock, its
header is the ground plus the same glow, only ~7% darker, so `.pf-top` and `.pf-dock` are tinted
glass (`rgba(5,26,30,…)`) and the ground's ornaments stay visible behind them, as the mock shows.