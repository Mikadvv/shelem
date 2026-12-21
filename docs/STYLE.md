# لایو شلم — design contract (the two sheets)

> **SUPERSEDED.** The binding contract is now [`docs/LIVE-PLAYBOOK.md`](LIVE-PLAYBOOK.md): the
> owner handed over a later, richer set of sheets (`Gemini_Generated_Image (1)…(10).png`) and the
> cut-layer PSD, and the rebuild follows those element by element. Keep this file only as the
> record of the palette and shape vocabulary it established.

This is the single source of truth for the look of the product. It is transcribed from the
two sheets the owner handed over in «استایل جدید»:

* **sheet A** — `Gemini_Generated_Image_*_qm1n3wgm1n3wgm1n*.jpeg`, `*_r7ahgrr7ahgrr7ah*.jpeg`
  (864x1152) — the element kit: player frames, LIVE badges, capsule buttons, wheel, coins,
  chests/gifts, playing cards + joker, suit gems, badges, chat/emoji, felt plate, gold trays.
* **sheet B** — `Gemini_Generated_Image_*_mygpaymygpaymygp*.jpeg` (1152x864) and
  `*_eqvzjveqvzjveqvz*.png` (1024x1024) — the master palette: monotone emerald + gold
  page, ornamental corner flourishes, ribbon titles, plates, dividers.
* **sheet C** — `Gemini_Generated_Image_*_r7ahgrr7ahgrr7ah (1)*.jpeg` (864x1152) — card art:
  8 card backs, ornate aces, two jokers, illustrated court cards.

Rule of the sheets: **one ground (emerald felt), one metal (gold), one cream — plus a
single jewel accent per chip.**  No third colour on a surface.  Nothing is a plain
rectangle: every border is a double gold line with corner diamonds, every heading sits on
a plaque or a ribbon, every button is a glossy capsule, every container has a medallion or
a rosette.  Persian text is cream/gold, always RTL.

## 1. Tokens

```
--emerald-900:#07201A   --emerald-800:#0A2C22   --emerald-700:#0E3B2E
--emerald-600:#124A38   --emerald-500:#175C43   --emerald-400:#1E7354
--gold-100:#FFF6DC      --gold-200:#F7E3AE      --gold-300:#EFCF85
--gold-400:#E0B863      --gold-500:#C79A46      --gold-600:#A3762C   --gold-700:#7A5216
--cream:#F4E9CE         --cream-dim:#D9C79B
--jewel-teal:#2E8F8A    --jewel-navy:#1E3A6E    --jewel-ruby:#9E2B24
--jewel-slate:#33473F   --jewel-blue:#2E6EB0    --jewel-green:#2E9E52
--muted:#7E9186         --danger:#C4382E
```

Metal gradient (borders, rims, ribbons):

```
linear-gradient(180deg,#FFFAE9 0%,#F3DC9E 18%,#D9AE55 50%,#A8762A 78%,#7A5216 100%)
```

Ground (any screen): `radial-gradient(120% 80% at 50% -10%, #1B5C44 0%, #0C3226 45%, #07201A 100%)`
Felt (table): `radial-gradient(90% 70% at 50% 40%, #14664C 0%, #0C4634 55%, #062A1F 100%)`

Surface recipes (use everywhere; nothing flat):

```
plate     : fill url(#gGreen) ; border 1.5px solid --gold-500 ; radius 12 ;
            outline 1px solid rgba(255,246,220,.35) offset -4px ; corner diamonds 6px
panel     : fill linear-gradient(180deg,#0E3B2E,#0A2C22) ; border 1px gold-600 var
            box-shadow inset 0 1px 0 rgba(255,246,220,.18), 0 2px 6px rgba(0,0,0,.45)
capsule   : radius 999 ; border 2px gold-500 ; background 180deg top-light -> colour -> 12% darker
            inset 0 1px 0 rgba(255,255,255,.55) (gloss), inset 0 -3px 6px rgba(0,0,0,.28)
chip      : radius 8 ; navy fill ; gold 1px border ; cream text, 10px letter-spacing .2px
plaque    : teardrop-ended green bar, gold rim, 3 lobes; label cream 15px, letter-spacing .3px
ribbon    : gold banner with V-cut ends + darker under-fold, title 17px cream
medallion : 64px round gold-rimmed, centre rosette (felt) or suit pip
divider   : centred gold glyph + 1px gold rules fading out both sides
tray      : gold wooden tray (sheet A bottom right) for grouped controls
```

## 2. Element kit mapping (what each sheet piece becomes in the app)

| sheet piece | app use |
| --- | --- |
| round LIVE avatar frame (gold ring, LIVE tab, 🎙/🎥 toggles) | every player seat on the felt; own profile chip in the lobby HUD |
| rectangular gold name frame + plate («سارا ★ 2») | opponents' name plates; lobby player row |
| octagonal frame («فریبا») | the top player / dealer seat |
| `آماده` green, `پاس` slate, `پیشنهاد: ۱۵۰` navy, `در حال جستجو…` blue capsules | table actions: آماده / پاس / پیشنهاد / در حال جست‌وجو |
| wheel + chests + gift boxes | the rewards / luck-wheel panel and the daily gift |
| gold coin stack, green T-coin (`$`, `₮` badges) | wallet balances in the HUD |
| card fan + single card | the felt hand, the kitty (پشت), foundation piles |
| joker + suit gems | trump chooser, joker badge, suit pills |
| «دعوت از دوستان», «ارسال هدیه» chips | friends sheet, gift sheet |
| «تورنمنت شمش‌ط» white oval badge | league / tournament badge |
| felt round plate + oval plate + gold trays | lobby panels, kitty plaque, button trays |
| emerald page with corner flourishes, ribbon titles, plates | the chrome of every screen |

## 3. Screen composition (phone, `--W = min(460px,100vw)`)

**Gate** (`home.html`, logged out): emerald page, 4 corner flourishes pinned to the frame,
one central **hero card** — logo plate (brand mark in a gold-rimmed medallion plate),
one gold **ribbon** with «لایو شلم» + «SHELEM LIVE» under it, then the team capsule
(ورود با حساب گوگل, white pill from sheet A, filled), a divider, then two short links.
The gate must be **centred vertically and not taller than the viewport**; no dead space.

**Lobby** (`home.html`, logged in): three fixed bands.
1. *HUD row (56px)*: own LIVE avatar frame + name plate + star on the right; coin chip and
   T-coin chip; a gold capsule menu button on the left.
2. *Body*: the hero band (league art inside a gold plate, matching the sheet's jewel
   plates: teal «لیگ تازه‌کار», navy «خبره», golden «افسانه‌ای», ruby «یاقوت»), the
   stat tiles (بازیکن / بردها / سکه) as `chip` tiles, then the CTA capsule «ورود برای بازی».
3. *Quick rows* (as on the sheets): «بازی با دوستان», «بازی با ربات‌ها», «بازی با قوانین»,
   plus the tab bar «کیف پول / مارکت / فریمیوم / حساب» drawn as a gold tray.

**Table** (`table.html`): emerald page + gold frame; inset felt well with a 1px gold line,
corner flourishes, centre rosette and a small «لایو شلم» pin; four seats as round LIVE
avatar frames with name plates, one octagonal for the dealer/opposite seat; kitty as a
small card stack under a «حاکم» medallion; hand as a fanned row of cards with lift on
hover/selection; bid/result drawn inside a `plaque` panel with `capsule` buttons.

## 4. Implementation constraints

* Assets live in `backend/cmd/play/web/assets/gem/` (SVG preferred for chrome, scaled by
  `--W`); every asset is referenced through a token so a board can re-skin it.
* `board.js` writes the `--m-*` tokens for the lobby and `--f-*` for the felt; the default
  board must be the emerald/gold one described here.
* No new framework, no inline base64, no font downloads: Vazirmatn with a Persian serif
  fallback stack (`Tahoma`, `Iranian Sans`, `Vazirmatn`), all sizes derived from `--W`.
* Anything that reads as a plain rectangle, a flat fill, or a raw `<button>` is a bug.
