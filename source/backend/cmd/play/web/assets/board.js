/* ===========================================================================
   SHELEM — the boards.

   One file, four boards, and no colour anywhere else. A board is a set of
   values (a palette, a felt recipe, a metal for the chrome, an ornament); this
   file writes those values onto :root as CSS custom properties, so every
   stylesheet in the app — the lobby and the table alike — re-skins itself from
   one DOM write. Nothing here knows a rule of Shelem.

   Game art: the frames are Kenney's *Fantasy UI Borders* (CC0, kenney.nl),
   re-painted per board by tools/make-game-assets.py; `live` is drawn in vector
   by tools/make-live-assets.py; the grounds and the card backs are ours
   (tools/gen-art.ps1). See web/assets/game/CREDITS.md.
   =========================================================================== */
(function(){
  "use strict";

  /* ---- the boards ---------------------------------------------------------
     All four are dark: a table lit from its own middle, not a white screen.
     `warrior` is iron and blood, `empire` is gold and porphyry, `legend` is a
     night of stars, and `live` — the shipped look — is emerald velvet under
     engraved gold. Everything the table draws is derived from one of them. */
  var BOARDS = {
    warrior: {
      label: "میدان نبرد", hint: "آهن و خون", art: "warrior",
      primary: "#D8503C", primaryDark: "#A8321F", secondary: "#C9A227", accent: "#8FA6B8",
      ground: ["#141A20", "#0A0D11", "#05070A"],
      panel: ["#2A343D", "#161D24", "#0D1216"],
      chrome: "#C8D6E2", chromeHi: "#F2F8FF", chromeDark: "#5A6B7A", chromeRGB: "200,214,226",
      tx: ["#EAF1F7", "#B7C6D2", "#8A9BA8"],
      rib: ["#7C2A1E", "#3E120B"],
      ok: ["#8FE0A4", "#2E9E52", "#1C7A3E"], onOk: "#04220C", okLine: "#CFF6DA",
      pos: "#9DF0B4", posSoft: "#D8F0C8",
      no1: "#FF9A82", no2: "#C1401F", onNo: "#2A0803", noLine: "#FFC7B6",
      neg: "#FFB3A2", noSoft: "#FFD2C4",
      urgent: "#FF7A6A", urgentSoft: "#FFD9D3",
      felt: { a: "#2B2A24", b: "#16150F", c: "#0A0A07", hue: "205deg", sat: ".35", bri: ".48",
        glow: "rgba(200,220,255,.10)", top: "rgba(6,8,12,.62)", bot: "rgba(4,6,9,.70)",
        weave: "rgba(220,235,255,.07)", weaveOp: ".30",
        orn: "#9FB3C6", ornHi: "#F2F8FF", ornLo: "#3B4A57", ornOp: ".20",
        line: "rgba(200,214,226,.26)", lineSoft: "rgba(200,214,226,.12)" },
      back: ["#3E4A56", "#141A20", "#DCE7F0"],
      gem: ["#7FD7C8", "#2A7A6E"]
    },
    empire: {
      label: "امپراتوری", hint: "طلا و سنگ", art: "empire",
      primary: "#F0CE7E", primaryDark: "#C79A38", secondary: "#9A5BD0", accent: "#FFE9AE",
      ground: ["#1A1109", "#0E0906", "#060302"],
      panel: ["#3A2A16", "#1E1409", "#120C05"],
      chrome: "#F0CE7E", chromeHi: "#FFF4D2", chromeDark: "#8A6420", chromeRGB: "240,206,126",
      tx: ["#FFF6E4", "#E0C79C", "#A98F6E"],
      rib: ["#6A3A8C", "#341A48"],
      ok: ["#9FE8A8", "#2E9E52", "#1C7A3E"], onOk: "#04220C", okLine: "#D6FFDD",
      pos: "#B9F0B4", posSoft: "#E6F0C8",
      no1: "#FFA98F", no2: "#C4551F", onNo: "#2A0E03", noLine: "#FFD2B6",
      neg: "#FFBBA2", noSoft: "#FFDCC4",
      urgent: "#FF8560", urgentSoft: "#FFDFD3",
      felt: { a: "#2A2018", b: "#16100B", c: "#0A0705", hue: "35deg", sat: ".50", bri: ".50",
        glow: "rgba(255,220,150,.14)", top: "rgba(12,7,3,.62)", bot: "rgba(8,4,2,.70)",
        weave: "rgba(255,225,170,.08)", weaveOp: ".26",
        orn: "#F0CE7E", ornHi: "#FFF4D2", ornLo: "#6A4A14", ornOp: ".24",
        line: "rgba(240,206,126,.30)", lineSoft: "rgba(240,206,126,.14)" },
      back: ["#6A3A8C", "#2A1236", "#FFE9AE"],
      gem: ["#9A5BD0", "#4A1F68"]
    },
    legend: {
      label: "افسانهای", hint: "شب و انار", art: "legend",
      primary: "#B9A6FF", primaryDark: "#7A63D6", secondary: "#E0556E", accent: "#FFD98A",
      ground: ["#100C22", "#08061A", "#03020B"],
      panel: ["#251E42", "#14102A", "#0A0818"],
      chrome: "#D8D0FF", chromeHi: "#F4F0FF", chromeDark: "#5B4A94", chromeRGB: "216,208,255",
      tx: ["#F2EEFF", "#C6BEE4", "#9089B4"],
      rib: ["#8C2A46", "#401020"],
      ok: ["#9FE8C4", "#2E9E7A", "#1C7A5E"], onOk: "#032018", okLine: "#D6FFEE",
      pos: "#B4F0D8", posSoft: "#D8F0E8",
      no1: "#FF9AB0", no2: "#C42A55", onNo: "#2A030E", noLine: "#FFC7D6",
      neg: "#FFB3C4", noSoft: "#FFD2DC",
      urgent: "#FF6F92", urgentSoft: "#FFD9E2",
      felt: { a: "#241633", b: "#120A1C", c: "#060310", hue: "255deg", sat: ".50", bri: ".42",
        glow: "rgba(216,208,255,.13)", top: "rgba(5,3,14,.64)", bot: "rgba(3,2,9,.72)",
        weave: "rgba(216,208,255,.07)", weaveOp: ".28",
        orn: "#D8D0FF", ornHi: "#F4F0FF", ornLo: "#4A3F7A", ornOp: ".22",
        line: "rgba(216,208,255,.26)", lineSoft: "rgba(216,208,255,.12)" },
      back: ["#2A1F4A", "#0D0A20", "#FFD98A"],
      gem: ["#FFD98A", "#8A5A14"]
    },
    live: {
      /* The shipped look. Emerald velvet under engraved gold.
         The split of roles matters and is the whole reason this board exists:
         `primary` is the VELVET — the ground, the felt, the button field — and
         `chrome` is the GOLD, which is only ever a line drawn on it. An earlier
         pass had gold as the primary and the interface came out looking like
         brass, so: green is the field, gold is the outline. */
      label: "زمرد", hint: "مخمل و طلا", art: "live",
      primary: "#1E6B52", primaryDark: "#123F31", secondary: "#C9A44C", accent: "#FFF3D2",
      ground: ["#0C2A21", "#07190F", "#04100B"],
      panel: ["#1B5741", "#0F3A2C", "#08241B"],
      chrome: "#C9A44C", chromeHi: "#FFF3D2", chromeDark: "#8A6420", chromeRGB: "201,164,76",
      tx: ["#F2EDDD", "#C9C3AC", "#8E8A76"],
      rib: ["#8A6420", "#3A2606"],
      ok: ["#A8E8B4", "#2E9E52", "#1C7A3E"], onOk: "#04220C", okLine: "#D6FFDD",
      pos: "#B4F0C4", posSoft: "#DCF0D8",
      no1: "#FFB0A0", no2: "#C4551F", onNo: "#2A0E03", noLine: "#FFD6C6",
      neg: "#FFC0AC", noSoft: "#FFE0D4",
      urgent: "#FF8F6E", urgentSoft: "#FFE2D8",
      felt: { a: "#15604A", b: "#0D3B2D", c: "#06201A", hue: "0deg", sat: "1.05", bri: ".82",
        glow: "rgba(255,243,210,.10)", top: "rgba(3,14,10,.60)", bot: "rgba(2,10,7,.70)",
        weave: "rgba(255,243,210,.07)", weaveOp: ".26",
        orn: "#C9A44C", ornHi: "#FFF3D2", ornLo: "#5A3F0E", ornOp: ".22",
        line: "rgba(201,164,76,.30)", lineSoft: "rgba(201,164,76,.13)" },
      back: ["#123F31", "#06201A", "#FFF3D2"],
      gem: ["#B8273F", "#4A0812"]
    }
  };

  /* ---- how the ground is laid ---------------------------------------------
     Four recipes over the same three colours: a woven field, a velvet, a plain
     cloth, and a night. The colours come from the board; only the laying is
     chosen here, which is why every board keeps all four. */
  var FELTS = {
    woven:   { label: "بافته", tex: true,  weave: true,  orn: false, edge: true,  sheen: true },
    velvet:  { label: "مخمل",  tex: false, weave: false, orn: true,  edge: true,  sheen: true },
    plain:   { label: "ساده",  tex: false, weave: true,  orn: false, edge: true,  sheen: false },
    starry:  { label: "شبانه", tex: true,  weave: false, orn: true,  edge: true,  sheen: true, wash: .55 }
  };

  /* ---- and the back of a card ---------------------------------------------
     The emblem is our own painted art per board; the rest are recipes that
     re-colour with the board, so a player can mix a felt from one board with a
     back from another and still get something designed. */
  var BACKS = {
    emblem:  { label: "نشان",   image: true },
    pattern: { label: "نقش",    pattern: true },
    lattice: { label: "بافت" },
    jewel:   { label: "نگین" },
    classic: { label: "کلاسیک" }
  };

  var KEY = "shelem.board", FKEY = "shelem.felt", BKEY = "shelem.back";
  var state = { board: "live", felt: "woven", back: "emblem" };

  function read(){
    try{
      var b = localStorage.getItem(KEY), f = localStorage.getItem(FKEY), k = localStorage.getItem(BKEY);
      if(BOARDS[b]) state.board = b;
      if(FELTS[f]) state.felt = f;
      if(BACKS[k]) state.back = k;
    }catch(e){}
    return state;
  }
  function save(){
    try{
      localStorage.setItem(KEY, state.board);
      localStorage.setItem(FKEY, state.felt);
      localStorage.setItem(BKEY, state.back);
    }catch(e){}
  }

  /* ---- our own ornaments, drawn rather than downloaded --------------------
     A rosette whose blades, dots and heart are generated, so the felt's central
     ornament re-colours with the board and costs no bytes. */
  var MEDALLION = (function(){
    var blades = "", dots = "", i;
    for(i = 0; i < 12; i++){
      blades += '<g transform="rotate(' + (i * 30) + ' 100 100)">' +
        '<path d="M100 30 C112 54 112 74 100 96 C88 74 88 54 100 30 Z"/></g>';
    }
    for(i = 0; i < 24; i++){
      var a = i * 15 * Math.PI / 180;
      dots += '<circle cx="' + (100 + 82 * Math.sin(a)).toFixed(2) + '" cy="' +
        (100 - 82 * Math.cos(a)).toFixed(2) + '" r="2.1"/>';
    }
    return '<svg viewBox="0 0 200 200" fill="none">' +
      '<g stroke="currentColor" stroke-width="1.1" opacity=".85">' +
      '<circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="76"/>' +
      '<circle cx="100" cy="100" r="34"/><circle cx="100" cy="100" r="26"/></g>' +
      '<g fill="currentColor" opacity=".55">' + blades + '</g>' +
      '<g fill="currentColor" opacity=".7">' + dots + '</g>' +
      '<g fill="currentColor" opacity=".9"><circle cx="100" cy="100" r="12"/></g>' +
      '</svg>';
  })();

  /* The fan behind the top ornament: the same drawing in three moods. It is the
     reference's grammar (a fan over the felt) drawn with our own shapes — sword
     blades for the warrior, sun feathers for the empire, star rays at night. */
  var FANS = {
    warrior: { n: 11, spread: 132, blade: "M100 152 C96 118 96 74 100 34 C104 74 104 118 100 152 Z",
      hub: '<path d="M74 148 h52 v7 h-52 z" opacity=".9"/><circle cx="100" cy="151" r="8"/>' },
    empire:  { n: 13, spread: 148, blade: "M100 152 C90 112 90 70 100 36 C110 70 110 112 100 152 Z",
      hub: '<circle cx="100" cy="150" r="12"/><circle cx="100" cy="150" r="6" fill="none" stroke-width="2"/>' },
    legend:  { n: 9,  spread: 118, blade: "M100 152 L96 66 L100 28 L104 66 Z",
      hub: '<circle cx="100" cy="150" r="9"/><path d="M100 138 l4 10 -4 4 -4 -4 z"/>' }
  };

  function fanSVG(board){
    var f = FANS[(BOARDS[board] || BOARDS.warrior).art] || FANS.warrior;
    var out = "", i, a;
    for(i = 0; i < f.n; i++){
      a = -f.spread / 2 + f.spread * i / (f.n - 1);
      out += '<g transform="rotate(' + a.toFixed(2) + ' 100 152)">' +
        '<path d="' + f.blade + '" style="fill:url(#fanmetal);stroke:rgba(0,0,0,.35);stroke-width:.7"/>' +
        '</g>';
    }
    return '<svg viewBox="0 0 200 168">' +
      '<defs><linearGradient id="fanmetal" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" style="stop-color:var(--f-orn-hi)"/>' +
      '<stop offset="60%" style="stop-color:var(--f-orn)"/>' +
      '<stop offset="100%" style="stop-color:var(--f-orn-lo)"/>' +
      '</linearGradient></defs>' + out +
      '<g style="fill:var(--f-orn-lo);stroke:var(--gold-hi);stroke-width:1.2">' + f.hub + '</g>' +
      '</svg>';
  }

  /* ---- our own icons: a small set, drawn once, tinted with currentColor ---
     Two kinds share the viewBox: solid marks (a filled silhouette) and line
     marks, which carry `fill="none" stroke="currentColor"` on the group. Both
     scale from `1em`, so an icon is placed by its text size, never a fixed
     pixel sprite. */
  var ICONS = {
    /* One rule for the whole set: a mark is drawn in `currentColor` alone —
       outlines, plus details at a lower opacity of the *same* colour. An icon
       that borrows a second colour is an icon that disappears on one of the
       boards, and there are three boards. */
    sword: '<path d="M12 2 L14 4 L14 13 L16 15 L15 16 L13 14 L11 14 L10 15 L9 14 L11 12 L11 4 Z M13 16 l1.5 5 h-1.2 l-1.3-4 z M10 16 l-1.5 5 h1.2 l1.3-4 z"/>',
    shield: '<path d="M12 2 L20 5 V12 C20 17 16 20 12 22 C8 20 4 17 4 12 V5 Z" opacity=".85"/>' +
      '<path d="M12 5.4 v13.2" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".45"/>',
    crown: '<path d="M3 18 h18 l-1.5-9 -4.5 4 -3-6 -3 6 -4.5-4 z" opacity=".9"/>' +
      '<path d="M4 20.4 h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".6"/>',
    coin: '<g fill="none" stroke="currentColor" stroke-width="1.8">' +
      '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.2"/></g>' +
      '<path d="M12 9.6 v4.8 M10.2 11.4 h3.6" fill="none" stroke="currentColor" ' +
      'stroke-width="1.5" stroke-linecap="round"/>',
    gem: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M7 3.4 h10 l4 5.8 -9 11.4 -9-11.4z"/>' +
      '<path d="M3.4 9.2 h17.2" opacity=".65"/>' +
      '<path d="M7 3.4 L12 9.2 17 3.4 M12 9.2 v11.4" opacity=".65"/></g>',
    scroll: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M7 4.4 h10 v12.2 a3.4 3.4 0 0 0 3.4 3.4 H9.2 a2.2 2.2 0 0 1 -2.2 -2.2z"/>' +
      '<path d="M7 4.4 a2.4 2.4 0 0 0 -2.4 2.4 v1.4 H7z" opacity=".7"/></g>' +
      '<path d="M10 9.4 h4.4 M10 12.4 h4.4" fill="none" stroke="currentColor" ' +
      'stroke-width="1.3" stroke-linecap="round" opacity=".6"/>',
    trophy: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M7.4 4 h9.2 v4 a4.6 4.6 0 0 1 -9.2 0z"/>' +
      '<path d="M7.4 5.2 H4.8 v2 a3 3 0 0 0 2.6 2.9 M16.6 5.2 h2.6 v2 a3 3 0 0 1 -2.6 2.9"/>' +
      '<path d="M11 13.4 h2 v4 h3.2 v2 H8.8 v-2 H12z"/></g>',
    lantern: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M9 3.4 h6 v2 H9z M12 5.4 a5.6 5.6 0 0 1 0 11.2 a5.6 5.6 0 0 1 0-11.2z"/>' +
      '<path d="M10 17.4 h4 v3.2 h-4z M12 8 v6" opacity=".8"/></g>',
    users: '<g fill="none" stroke="currentColor" stroke-width="1.7">' +
      '<circle cx="9" cy="8" r="3.2"/><path d="M3.4 20 c0-3.1 2.5-5.6 5.6-5.6 s5.6 2.5 5.6 5.6"/>' +
      '<circle cx="16.8" cy="10" r="2.4" opacity=".75"/></g>',
    home: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">' +
      '<path d="M3 11 L12 3.4 L21 11 V20.4 H14.6 V14.8 H9.4 V20.4 H3z"/></g>',
    card: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M8 3.4 h7 l4 4 v13.2 H8z"/><path d="M15 3.4 v4 h4"/></g>' +
      '<path d="M12.6 11.6 l1.5 1.9 -1.5 1.9 -1.5-1.9z" opacity=".8"/>',
    dice: '<g fill="none" stroke="currentColor" stroke-width="1.7">' +
      '<rect x="4" y="4" width="16" height="16" rx="3"/>' +
      '<circle cx="9" cy="9" r="1.35"/><circle cx="15" cy="15" r="1.35"/>' +
      '<circle cx="15" cy="9" r="1.35"/><circle cx="9" cy="15" r="1.35"/></g>',
    /* --- the lobby's own vocabulary --------------------------------------- */
    wheel: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
      '<circle cx="12" cy="12.4" r="8.4"/><circle cx="12" cy="12.4" r="2.2"/>' +
      '<path d="M12 4 V10.2 M3.6 12.4 H9.8 M12 20.8 V14.6 M20.4 12.4 H14.2" opacity=".85"/>' +
      '<path d="M6 6.4 l4.2 4.2 M18 6.4 l-4.2 4.2 M6 18.4 l4.2-4.2 M18 18.4 l-4.2-4.2" opacity=".55"/></g>' +
      '<path d="M12 1.4 l1.9 2.8 h-3.8z" opacity=".9"/>',
    ad: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<rect x="2.4" y="6" width="19.2" height="13.6" rx="2.6"/>' +
      '<path d="M10.4 9.8 L16 12.8 L10.4 15.8 Z"/></g>' +
      '<path d="M6.4 6 L10 2.6 h3.2 L9.6 6z" opacity=".7"/>',
    market: '<g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">' +
      '<path d="M4 20 V9.4 M10 20 V4.6 M16 20 v-6.6 M21 20 V7.4"/></g>' +
      '<path d="M3.4 20.6 h17.2" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"/>',
    wallet: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M4 5.8 A2.4 2.4 0 0 1 6.4 3.4 H18 a1.8 1.8 0 0 1 1.8 1.8 v1.6 H6.4 A2.4 2.4 0 0 0 4 9.2z"/>' +
      '<path d="M4 7.6 h15.6 a1.8 1.8 0 0 1 1.8 1.8 v8 A2.6 2.6 0 0 1 18.8 20 H6.6 A2.6 2.6 0 0 1 4 17.4z"/>' +
      '<circle cx="16.4" cy="13.2" r="1.5"/></g>',
    help: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
      '<circle cx="12" cy="12" r="8.8"/>' +
      '<path d="M9.4 9.4 a2.7 2.7 0 1 1 3.4 2.9 v1.4"/>' +
      '<circle cx="12.6" cy="16.8" r="1.15" fill="currentColor" stroke="none"/></g>',
    flame: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M12 2.6 c3.4 3.2 5.4 6 5.4 8.8 a5.4 5.4 0 0 1 -10.8 0 c0-1.6 .7-3 1.8-4.4"/>' +
      '<path d="M12 10.4 c1.5 1.5 2.3 2.7 2.3 3.9 a2.3 2.3 0 0 1 -4.6 0 c0-1.2 .8-2.4 2.3-3.9z" opacity=".8"/></g>',
    bell: '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">' +
      '<path d="M12 3 a5.6 5.6 0 0 1 5.6 5.6 c0 3.4 1.4 4.8 1.4 4.8 H5 s1.4-1.4 1.4-4.8 A5.6 5.6 0 0 1 12 3z"/>' +
      '<path d="M9.8 17.4 a2.2 2.2 0 0 0 4.4 0"/></g>',
    menu: '<g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">' +
      '<path d="M4 7 h16 M4 12 h16 M4 17 h10"/></g>',
    close: '<g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round">' +
      '<path d="M6 6 L18 18 M18 6 L6 18"/></g>'
  };
  /* A gap in the set shows an empty frame rather than the wrong icon: a lobby
     drawn with somebody else's glyphs is worse than a lobby with one hole. */
  function icon(name, cls){
    var body = ICONS[name];
    return '<svg class="gi ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (body || "") + '</svg>';
  }

  /* The brand: our own mark, not a borrowed suit. A fanned pair of cards, the
     four suits each legible on it, and the game's metal for the ring — so the
     first screen already wears the table's furniture rather than a logo that has
     nothing to do with the hand it is about to deal. */
  function brand(){
    /* One legible mark rather than a pattern: the ace of spades, drawn at 100x100
       and placed by one transform, so it stays sharp at any size the CSS asks
       for. The ring is the game's metal and the card is the board's own plate. */
    var pip =
      '<path transform="translate(10 10) scale(.8)" d="' +
      'M50 6 C31 26 22 38 22 51 c0 11 7 17 15 13 v10 h26 v-10 c8 4 15 -2 15 -13 ' +
      'C78 38 69 26 50 6z"/>';
    var refl = '<path transform="translate(10 10) scale(.8) translate(50 94) scale(1 -1) translate(-50 -94)" ' +
      'd="M50 76 C40 84 33 88 27 88 c-3 0 -5 -1 -5 -3 0 -3 4 -5 9 -5 h19 z" opacity=".35"/>';
    return '<svg class="brandmark" viewBox="0 0 100 100" aria-hidden="true">' +
      '<g fill="none" style="color:var(--gold)">' +
        '<circle cx="50" cy="50" r="47" stroke="currentColor" stroke-width="2.2" opacity=".55"/>' +
        '<circle cx="50" cy="50" r="40" stroke="currentColor" stroke-width="1" opacity=".28"/>' +
      '</g>' +
      '<rect x="14" y="8" width="72" height="84" rx="10" style="fill:var(--p-1)" ' +
        'stroke="var(--gold)" stroke-width="2.6"/>' +
      '<rect x="19" y="13" width="62" height="74" rx="7" fill="none" ' +
        'style="stroke:var(--gold-dark)" stroke-width="1.2" opacity=".75"/>' +
      '<g style="fill:var(--gold-hi)">' + pip + refl + '</g>' +
      '</svg>';
  }

  /* ---- writing the board -------------------------------------------------- */
  /** A lighter mix of a colour with white, for the second tone of a pair. */
  function lighten(hex, amount){
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    function up(v){ return Math.round(v + (255 - v) * amount); }
    function two(v){ return ("0" + up(v).toString(16)).slice(-2); }
    return "#" + two(r) + two(g) + two(b);
  }

  function tokens(b){
    var f = b.felt, back = b.back;
    var onDark = b.ground[2];
    return {
      /* the lobby's own names: one vocabulary, two screens */
      "--m-ground-1": b.ground[0], "--m-ground-2": b.ground[1],
      "--m-surface": b.panel[1], "--m-surface-2": b.panel[0],
      "--m-primary": b.primary, "--m-primary-2": lighten(b.primary, .28),
      "--m-primary-ink": onDark,
      "--m-secondary": b.secondary,
      "--m-positive": b.ok[1], "--m-positive-ink": b.ok[0],
      "--m-info": b.secondary, "--m-info-ink": lighten(b.secondary, .30),
      "--m-accent": b.accent, "--m-accent-ink": b.accent,
      "--m-ink": b.tx[0], "--m-ink-soft": b.tx[1], "--m-ink-faint": b.tx[2],
      "--m-felt-1": f.a, "--m-felt-2": f.b, "--m-table-line": f.line,
      "--m-highlight": b.chromeHi,
      /* and the table's */
      "--gold": b.chrome, "--gold-hi": b.chromeHi, "--gold-dark": b.chromeDark,
      "--gold-rgb": b.chromeRGB, "--gold-line": b.chromeHi, "--on-gold": b.ground[2],
      "--p-1": b.panel[0], "--p-2": b.panel[1], "--p-3": b.panel[2],
      "--tx-1": b.tx[0], "--tx-2": b.tx[1], "--tx-3": b.tx[2],
      "--rib-1": b.rib[0], "--rib-2": b.rib[1],
      "--ok-1": b.ok[0], "--ok-2": b.ok[1], "--ok-3": b.ok[2],
      "--on-ok": b.onOk, "--ok-line": b.okLine, "--pos": b.pos, "--pos-soft": b.posSoft,
      "--no-1": b.no1, "--no-2": b.no2, "--on-no": b.onNo, "--no-line": b.noLine,
      "--neg": b.neg, "--no-soft": b.noSoft,
      "--urgent": b.urgent, "--urgent-soft": b.urgentSoft,
      "--app-1": b.ground[0], "--app-2": b.ground[1], "--app-3": b.ground[2],
      "--f-a": f.a, "--f-b": f.b, "--f-c": f.c,
      "--f-glow": f.glow, "--f-top": f.top, "--f-bot": f.bot,
      "--f-weave": f.weave, "--f-weave-op": f.weaveOp,
      "--f-orn": f.orn, "--f-orn-hi": f.ornHi, "--f-orn-lo": f.ornLo, "--f-orn-op": f.ornOp,
      "--f-line": f.line, "--f-line-soft": f.lineSoft,
      "--f-hue": f.hue, "--f-sat": f.sat, "--f-bri": f.bri,
      "--b-1": back[0], "--b-2": back[1], "--b-3": back[2],
      "--gem-1": b.gem[0], "--gem-2": b.gem[1],
      "--frame-plate": 'url("/assets/game/plate-' + b.art + '.EXT")',
      "--frame-panel": 'url("/assets/game/panel-' + b.art + '.EXT")',
      "--frame-plaque": 'url("/assets/game/plaque-' + b.art + '.EXT")',
      "--frame-step": 'url("/assets/game/step-' + b.art + '.EXT")',
      "--frame-oct": 'url("/assets/game/oct-' + b.art + '.EXT")',
      "--frame-div": 'url("/assets/game/div-' + b.art + '.EXT")',
      "--felt-img": 'url("/assets/game/felt-' + b.art + '.jpg")',
      "--back-emblem": 'url("/assets/game/back-' + b.art + '.EXT")',
      "--pat-a": 'url("/assets/game/pat-a-' + b.art + '.EXT")',
      "--pat-b": 'url("/assets/game/pat-b-' + b.art + '.EXT")',
      "--sheet-panel": 'url("/assets/game/sheet-' + b.art + '.EXT")',
      "--inset-panel": 'url("/assets/game/inset-' + b.art + '.EXT")',
      "--bar-plate": 'url("/assets/game/bar-' + b.art + '.EXT")',
      "--bar-press": 'url("/assets/game/barp-' + b.art + '.EXT")',
      "--sq-plate": 'url("/assets/game/sq-' + b.art + '.EXT")',
      "--sq-press": 'url("/assets/game/sqp-' + b.art + '.EXT")',
      /* The hand-cut ornament kit, cut from the design sheets the owner handed
         over (tools/cut-kit.py → /assets/ui). Each of these is one element in
         one file, because a flattened sheet cannot be re-coloured: a corner
         bracket that is its own file can be tinted, a rule that is its own file
         can stretch to whatever the plate under it is wide. */
      "--gem-banner": 'url("/assets/ui/frame-plate-green.png")',
      "--gem-corner": 'url("/assets/ui/corner-blue-tl.png")',
      "--gem-corner-lt": 'url("/assets/ui/corner-lotus.png")',
      "--gem-corner-rt": 'url("/assets/ui/corner-lotus-tr.png")',
      "--gem-rule-a": 'url("/assets/ui/rule-flower.png")',
      "--gem-rule-b": 'url("/assets/ui/rule-scroll.png")',
      "--gem-rule-c": 'url("/assets/ui/rule-flower2.png")',
      "--gem-ribbon": 'url("/assets/ui/ribbon-gold.png")',
      "--gem-medallion": 'url("/assets/ui/medallion-suits.png")',
      "--gem-damask": 'url("/assets/ui/felt-damask.jpg")',
      /* The sheet art itself, whole: the room behind the lobby, the table's
         velvet, the empty gold frame and the round seal that carries the brand.
         These are photographs, not cut-outs, so they are grounds rather than
         frames — a ground has no transparent edge to lose. */
      "--ui-felt-tile": 'url("/assets/ui/felt-tile.jpg")',
      "--ui-felt-damask": 'url("/assets/ui/felt-damask.jpg")',
      "--ui-felt-border": 'url("/assets/ui/felt-border.jpg")',
      "--ui-frame-gold": 'url("/assets/ui/frame-gold.jpg")',
      "--ui-seal": 'url("/assets/ui/logo-medallion.png")',
      "--ui-lockup": 'url("/assets/ui/logo-lockup.png")',
      "--ui-title": 'url("/assets/ui/frame-title.png")',
      /* .EXT is resolved by a second pass at the end of tokens(): a board's art
         is .svg when it was drawn in vector (`live`) and .png when it came from
         the Kenney repaint. A border-image URL that 404s takes the whole frame
         with it, so nothing may hard-code the extension here. */
    };
  }

  function feltHTML(){
    var board = BOARDS[state.board] || BOARDS.warrior;
    var felt = FELTS[state.felt] || FELTS.woven;
    var html = "";
    if(felt.tex) html += '<div class="photo"></div>';
    else html += '<div class="ground"></div>';
    if(felt.wash) html += '<div class="stars"></div>';
    html += '<div class="wash"></div>';
    if(felt.weave) html += '<div class="weave"></div>';
    if(felt.orn) html += '<div class="orn">' + MEDALLION + '</div>';
    if(felt.edge) html += '<div class="edge"></div>';
    if(felt.sheen) html += '<div class="sheen"></div>';
    return html;
  }

  function apply(){
    var b = BOARDS[state.board] || BOARDS.warrior;
    var root = document.documentElement;
    var vars = tokens(b), k;
    /* Resolve .EXT last, once, for every URL that carries it. Doing it here
       rather than in tokens() keeps the extension decision in exactly one place
       instead of repeated on sixteen lines. */
    var ext = b.art === "live" ? ".svg" : ".png";
    for(k in vars) if(vars.hasOwnProperty(k)){
      root.style.setProperty(k, String(vars[k]).split(".EXT").join(ext));
    }
    root.setAttribute("data-board", state.board);
    root.setAttribute("data-felt", state.felt);
    root.setAttribute("data-back", state.back);
    var felt = document.getElementById("felt");
    if(felt) felt.innerHTML = feltHTML();
    var fan = document.getElementById("fanorn");
    if(fan) fan.innerHTML = fanSVG(state.board);
  }

  function set(board){ if(BOARDS[board]){ state.board = board; save(); apply(); } return state; }
  function setFelt(f){ if(FELTS[f]){ state.felt = f; save(); apply(); } return state; }
  function setBack(k){ if(BACKS[k]){ state.back = k; save(); apply(); } return state; }

  /* ---- one picker, two screens -------------------------------------------
     The lobby and the table both offer the same three choices. The mark-up is
     built here so a new felt appears in both places at once, with a preview of
     itself rather than a word the player has to decode. */
  function chipHTML(group, key, label, on, style){
    return '<button type="button" class="lk ' + (on ? "on" : "") + '" ' +
      'data-look="' + group + '" data-look-key="' + key + '">' +
      (on ? '<span class="tick">✓</span>' : "") +
      '<span class="sw" style="' + (style || "") + '"></span>' +
      '<span class="nm">' + label + '</span></button>';
  }

  function pickHTML(group){
    var b = BOARDS[state.board] || BOARDS.warrior, out = [], keys, i, k;
    if(group === "board"){
      keys = Object.keys(BOARDS);
      for(i = 0; i < keys.length; i++){
        k = keys[i];
        out.push(chipHTML("board", k, BOARDS[k].label, state.board === k,
          "background:linear-gradient(135deg," + BOARDS[k].primary + " 0 34%," +
          BOARDS[k].chrome + " 34% 67%," + BOARDS[k].panel[1] + " 67% 100%)"));
      }
      return out.join("");
    }
    if(group === "felt"){
      keys = Object.keys(FELTS);
      for(i = 0; i < keys.length; i++){
        k = keys[i];
        out.push(chipHTML("felt", k, FELTS[k].label, state.felt === k,
          FELTS[k].tex ? "background-image:var(--felt-img);background-size:cover"
                       : "background:linear-gradient(160deg,var(--f-a),var(--f-c))"));
      }
      return out.join("");
    }
    keys = Object.keys(BACKS);
    for(i = 0; i < keys.length; i++){
      k = keys[i];
      var style = k === "emblem" ? "background-image:var(--back-emblem);background-size:cover"
        : k === "pattern" ? "background-image:var(--pat-a);background-size:cover"
        : k === "classic" ? "background-image:url(/assets/cardback.jpg);background-size:cover"
        : "background:linear-gradient(160deg,var(--b-1),var(--b-2))";
      out.push(chipHTML("back", k, BACKS[k].label, state.back === k, style));
    }
    return out.join("");
  }

  /** Handle a click on any picker: returns true when it was one. */
  function pick(ev){
    var el = ev && ev.target && ev.target.closest ? ev.target.closest("[data-look]") : null;
    if(!el) return false;
    var group = el.getAttribute("data-look"), key = el.getAttribute("data-look-key");
    if(group === "board") set(key);
    else if(group === "felt") setFelt(key);
    else if(group === "back") setBack(key);
    return true;
  }

  read();
  window.ShelemBoards = {
    BOARDS: BOARDS, FELTS: FELTS, BACKS: BACKS,
    state: state, read: read, apply: apply, set: set, setFelt: setFelt, setBack: setBack,
    icon: icon, brand: brand, fanSVG: fanSVG, medallion: MEDALLION,
    pickHTML: pickHTML, pick: pick, label: function(){ return (BOARDS[state.board] || BOARDS.warrior).label; }
  };
  /* Paint as early as the document allows: a board that arrives after the first
     frame is a flash of somebody else's table. */
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply);
  else apply();
})();
