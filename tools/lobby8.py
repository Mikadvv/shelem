# -*- coding: utf-8 -*-
"""Rewrite the lobby's JavaScript to the sheet-8 layout.

Every replacement below is asserted to match exactly once: a silent no-op in a
2000-line file is how a screen ends up half-old and half-new.
"""
import io
import sys

P = r'D:\shelem\backend\cmd\play\home.html'
src = io.open(P, encoding='utf-8').read()

def sub(old, new, tag):
    global src
    n = src.count(old)
    if n != 1:
        raise SystemExit('!! %s: found %d times' % (tag, n))
    src = src.replace(old, new)
    print('ok  %s' % tag)

# ---------------------------------------------------------------- 1. fragGame
start = src.index('  function fragGame(){')
end = src.index('  function bindFragment(key){')
FRAG = u'''  function fragGame(){
    const R = H.rooms || {};
    const mine = R.mine;
    const stake = Number(H.stake || 0);

    // Four plaques, four doors. The plaque, its frame and the art on it are the
    // owner's sheet; only the writing on the empty half is ours, and each of
    // them is a real way into a game rather than a picture of one.
    const html = `
      <button class="hl hlp lp1" data-room-quick="1" aria-label="بازی آنلاین">
        <span class="lp-t">بازی آنلاین</span>
        <span class="lp-s">میز سریع · ورودی ${nf(stake)} سکه</span>
      </button>
      <button class="hl hlp lp2" data-room-private="1" aria-label="میز خصوصی">
        <span class="lp-t">میز خصوصی</span>
        <span class="lp-s">با کد دعوت، فقط با دوستانت</span>
      </button>
      <button class="hl hlp lp3" data-join-open="1" aria-label="ورود با کد دعوت">
        <span class="lp-t">ورود با کد دعوت</span>
        <span class="lp-s">کد دوستت را بزن و بنشین</span>
      </button>
      <button class="hl hlp lp4" data-start="offline" aria-label="تمرین آفلاین">
        <span class="lp-t">تمرین آفلاین</span>
        <span class="lp-s">بدون شرط</span>
      </button>
      <button class="hl hlp hwheel" data-sheet="wheel" aria-label="گردونهٔ شانس"></button>
      <button class="hl hlp hq1" data-sheet="buy" aria-label="خرید سکه"></button>
      <button class="hl hlp hq2" data-sheet="referral" aria-label="دعوت دوستان"></button>
      <button class="hl hlp hq3" data-sheet="transfer" aria-label="انتقال سکه"></button>
      <div class="hr-join" id="hJoinBox" hidden>
        <div class="hfield"><label>کد دعوت دوستتان</label><input id="joinCode" placeholder="SH-XXXX"></div>
        <button class="hbig" id="joinGo">نشستن روی میز</button>
      </div>`;

    // What is live goes above the bar, over the tiles: a table that is waiting
    // for you outranks a shortcut to the shop.
    let live = "";
    if(mine && (mine.state === "waiting" || mine.state === "running")){
      const running = mine.state === "running";
      live += `
        <div class="hr-table">
          <span>${running ? "میز شما در جریان است" : "میز شما در انتظار بازیکن"}</span>
          <b>${running ? "پات " + nf(mine.pot) + " سکه" : nf(mine.stake) + " سکه ورودی"}</b>
          <span class="hr-k">${nf(mine.filled)} از ${nf(mine.seatsN)} صندلی${mine.code ? " · " + esc(mine.code) : ""}</span>
        </div>
        <div class="hr-row">
          ${running
            ? `<button data-room-back="1">برگشت به میز</button>`
            : `<button data-room-start="${esc(mine.id)}">شروع با ربات‌ها</button>
               <button class="ghost" data-room-leave="${esc(mine.id)}">لغو میز</button>`}
        </div>`;
      if(mine.error) live += `<div class="hr-note">میز شروع نشد: ${esc(mine.error)}</div>`;
    }
    if(R.result && R.result.stake){
      const cls = R.result.draw ? "draw" : (R.result.won ? "win" : "lose");
      live += `<div class="el result ${cls}">${esc(R.result.text)}</div>`;
    }
    const liveEl = $id("hLive");
    if(liveEl && liveEl.innerHTML !== live) liveEl.innerHTML = live;
    return html;
  }

  /* The ways into a game that the plaques ask for. Kept as one function so a
     door is described once, in one place, and the plaque only names it. */
  function startAction(key){
    if(key === "offline"){
      if(window.feltRoomLeave) window.feltRoomLeave();
      enterTable();
      notice("تمرین آزاد — بدون شرط");
      return;
    }
    if(key === "private"){ roomCall("create", {kind: "private", stake: H.stake}); return; }
    if(key === "resume"){
      const mine = (H.rooms || {}).mine;
      if(mine && (mine.state === "running" || mine.state === "waiting")) enterTable();
      else notice("میزی برای ادامه نیست", true);
    }
  }
  window.startAction = startAction;

'''
src = src[:start] + FRAG + src[end:]
print('ok  fragGame replaced')

# ------------------------------------------------- 2. the bar's order + marks
sub(u'''  // The order on the bar, with the game in the middle.
  const FRAGMENT_ORDER = ["wallet", "market", "game", "premium", "account"];''',
    u'''  // The order on the bar, read off the sheet's own five marks, left to right:
  // a laurel cup, a coin with the Tether mark, the tent (the game), two speech
  // bubbles, a chest. The marks are baked into the sheet, so the order is the
  // art's order, not ours: cup = prizes, coins = wallet, tent = play,
  // bubbles = the people, chest = the shop.
  const FRAGMENT_ORDER = ["premium", "wallet", "game", "account", "market"];''',
    'FRAGMENT_ORDER')

sub(u'''  function paintBar(){
    const el = $id("hBar");
    if(!el) return;
    const html = FRAGMENT_ORDER.map(key => `
      <button class="${H.fragment === key ? "on" : ""}" data-frag="${key}">
        <i>${icon(FRAGMENTS[key].icon) || FRAGMENTS[key].icon}</i><span>${FRAGMENTS[key].label}</span>
      </button>`).join("");''',
    u'''  function paintBar(){
    const el = $id("hBar");
    if(!el) return;
    // Each slot wears its own cut-out from the sheet (h-nav-1..5); the label is
    // for a screen reader, because the art already says it.
    const html = FRAGMENT_ORDER.map((key, i) => `
      <button class="${H.fragment === key ? "on" : ""}" data-frag="${key}"
              aria-label="${FRAGMENTS[key].label}"
              style="background-image:url('/assets/ui-h/h-nav-${i + 1}.png')">
        <span>${FRAGMENTS[key].label}</span>
      </button>`).join("");''',
    'paintBar')

# --------------------------------------------- 3. which tab the CSS is looking at
sub(u'''    H.fragment = key;
    paintBar();
    const pane = $id("hPane");''',
    u'''    H.fragment = key;
    const home = $id("home");
    if(home) home.dataset.frag = key;   // the stylesheet switches on this
    paintBar();
    const pane = $id("hPane");''',
    'openFragment dataset')

sub(u'''    bindFragment(key);
    if(key === "game") bindLeagues();''',
    u'''    bindFragment(key);''',
    'drop bindLeagues')

# ------------------------------------------------ 4. identity lives on the bar
sub(u'''    } else {
      html = `
        <div class="hme-row">
          <div class="hme-av"><img src="/assets/av-me.jpg" alt=""></div>
          <div class="hme-who">
            <b>@${esc(me.handle)}</b>
            <span>${esc(me.name || "")}${me.email ? " · " + esc(me.email) : ""}</span>
          </div>
        </div>
        <div class="hme-note">این آیدی را به دوستانتان بدهید؛ با همین آیدی دعوت می‌شوید و
          انتقال درون‌برنامه‌ای انجام می‌شود.</div>`;
    }''',
    u'''    } else {
      // Signed in with a handle: who you are is on the medallion at the top of
      // the lobby and on the account tab. A third plaque saying it again would
      // only push the game down the screen.
      html = "";
    }''',
    'paintMe signed-in')

# ------------------------------------------------------- 5. the marks' handlers
sub(u'''  $id("hMenu").onclick = () => { if(typeof openMenu === "function"){ openMenu(); } };
  /* The two controls that live in this file's static mark-up paint their own
     marks here: one icon set, drawn by /assets/board.js, so the ☰ and the × are
     our own shapes like every other mark in the app. */
  $id("hMenu").innerHTML = icon("menu");
  $id("hsClose").innerHTML = icon("close");''',
    u'''  /* The lobby's top bar. The marks themselves are the sheet's own cut-outs, so
     these controls carry nothing but the way in: the medallion is the account,
     the gear the settings that live on it, the menu the shop, and the bell the
     prizes. */
  const menuBtn = $id("hMenu");
  if(menuBtn) menuBtn.onclick = () => openFragment("market");
  const gearBtn = $id("hGear");
  if(gearBtn) gearBtn.onclick = () => openFragment("account");
  const bellBtn = $id("hBell");
  if(bellBtn) bellBtn.onclick = () => openFragment("premium");
  const medalBtn = $id("hMedal");
  if(medalBtn) medalBtn.onclick = () => openFragment("account");
  /* The sheet's close mark is drawn by /assets/board.js like every other mark
     in the app; the lobby's marks are cut-outs and need no icon at all. */
  $id("hsClose").innerHTML = icon("close");''',
    'top-bar wiring')

io.open(P, 'w', encoding='utf-8', newline='\n').write(src)
print('written', P, len(src), 'chars')