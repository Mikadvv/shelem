# -*- coding: utf-8 -*-
"""Paint every asset the boards need, from open game art into our own colours.

Two families:

1. CHROME — Kenney's *Fantasy UI Borders* and *UI Adventure Pack* (both CC0,
   kenney.nl). The frames are white-on-alpha, so they are re-painted with a
   vertical metal ramp; the adventure panels/buttons are shaded, so they are
   re-coloured through their own luma, which keeps the bevel and loses the
   beige. One set per board, so the chrome is never a fixed gold.

2. ART — the grounds and the card backs, painted for us by tools/gen-art.ps1
   (docs/ref/art/*.png). Here they are cropped and compressed: a felt becomes a
   tileable-ish ground, a card back is trimmed to the card inside the picture.

Run: python tools/make-game-assets.py
"""
import io
import os

from PIL import Image, ImageOps

KENNEY = r"D:\shelem\.tmp-assets\kenney"
BORDERS = r"D:\shelem\.tmp-assets\fantasy-ui-borders\PNG"
ART = r"D:\shelem\docs\ref\art"
OUT = r"D:\shelem\backend\cmd\play\web\assets\game"

# ---- 1. chrome shapes: family, kind, index inside the borders pack ---------
SHAPES = {
    "plate":  ("Default", "Border", "010"),   # bold corner brackets: rows, buttons
    "panel":  ("Default", "Border", "004"),   # thick double frame: sheets, drawer
    "plaque": ("Default", "Border", "002"),   # bracket + side notch: HUD plaques
    "step":   ("Default", "Border", "027"),   # stepped square: seats, chips
    "oct":    ("Default", "Border", "021"),   # notched octagon: small chips
    "div":    ("Default", "Divider", "001"),  # a rule with a tick at its end
}

# light metal at the top of a frame, dark at the bottom, per board
METALS = {
    "warrior": ("#c8d6e2", "#5a6b7a"),
    "empire":  ("#ffe9ae", "#9a6b1c"),
    "legend":  ("#d8d0ff", "#5b4a94"),
}

# The plates (sheets, rows, buttons) are not metal: they are forged stone or
# leather, so they are painted dark — a bright top edge, a near-black base.
PLATES = {
    "warrior": ("#4a5864", "#0d1318"),
    "empire":  ("#4e3820", "#120c06"),
    "legend":  ("#332a58", "#090713"),
}

# ---- 2. shaded adventure pieces: source file -> our name --------------------
# (each is re-coloured board-dark -> board-metal, so the bevel survives)
SHADED = {
    "sheet": "adventure/panel_brown.png",              # the big panel behind a sheet
    "inset": "adventure/panelInset_beige.png",         # an inset well: rows, chips
    "bar":   "adventure/buttonLong_brown.png",         # the long plate of a ladder button
    "barp":  "adventure/buttonLong_brown_pressed.png",
    "sq":    "adventure/buttonSquare_brown.png",        # a small square plate
    "sqp":   "adventure/buttonSquare_brown_pressed.png",
    "pat-a": "patterns/pattern_01.png",
    "pat-b": "patterns/pattern_05.png",
}


def hexrgb(value):
    return tuple(int(value[i:i + 2], 16) for i in (1, 3, 5))


def ramp(size, top, bottom):
    """A vertical metal ramp, one colour per row."""
    img = Image.new("RGB", size)
    px = img.load()
    t, b = hexrgb(top), hexrgb(bottom)
    for y in range(size[1]):
        k = y / max(1, size[1] - 1)
        row = tuple(int(t[c] + (b[c] - t[c]) * k) for c in range(3))
        for x in range(size[0]):
            px[x, y] = row
    return img


def write(im, name):
    path = os.path.join(OUT, name)
    im.save(path)
    return path


def paint_frames():
    made = []
    for board, (top, bottom) in METALS.items():
        for name, (family, kind, index) in SHAPES.items():
            stem = ("panel-border-%s.png" % index) if kind == "Border" else ("divider-%s.png" % index)
            src = Image.open(os.path.join(BORDERS, family, kind, stem)).convert("RGBA")
            layer = ramp(src.size, top, bottom).convert("RGBA")
            layer.putalpha(src.split()[3])
            made.append(write(layer, "%s-%s.png" % (name, board)))
    return made


def paint_shaded():
    made = []
    for board, (top, bottom) in PLATES.items():
        dark = hexrgb(bottom)
        light = hexrgb(top)
        for name, rel in SHADED.items():
            src = Image.open(os.path.join(KENNEY, rel)).convert("RGBA")
            grey = src.convert("L")
            # a pattern is a motif, not a plate: it keeps its own two tones
            if name.startswith("pat-"):
                dark, light = hexrgb(PLATES[board][1]), hexrgb(METALS[board][0])
            coloured = ImageOps.colorize(grey, black=dark, white=light).convert("RGBA")
            coloured.putalpha(src.split()[3])
            made.append(write(coloured, "%s-%s.png" % (name, board)))
            dark, light = hexrgb(PLATES[board][1]), hexrgb(PLATES[board][0])
    return made


# ---- the painted art: grounds are compressed, backs are trimmed to the card -
def trim_card(im):
    """The generator draws a card on a backdrop; find the card and cut it out."""
    im = im.convert("RGB")
    w, h = im.size
    corner = im.getpixel((3, 3))
    # a pixel counts as "card" when it differs from the backdrop noticeably
    def differs(px):
        return sum(abs(px[i] - corner[i]) for i in range(3)) > 60
    left, right = w, 0
    top, bottom = h, 0
    step = 2
    for y in range(0, h, step):
        for x in range(0, w, step):
            if differs(im.getpixel((x, y))):
                left = min(left, x); right = max(right, x)
                top = min(top, y); bottom = max(bottom, y)
    if right - left < w * 0.18 or bottom - top < h * 0.18:
        # nothing card-like found: take a centred 2:3 slice instead
        left, right = int(w * 0.32), int(w * 0.68)
        top, bottom = int(h * 0.06), int(h * 0.94)
    # grow a hair so the card's own edge stays inside the cut
    pad = int(min(right - left, bottom - top) * 0.02)
    left, top = max(0, left - pad), max(0, top - pad)
    right, bottom = min(w, right + pad), min(h, bottom + pad)
    cut = im.crop((left, top, right, bottom))
    # a card is 2:3; cut the longest 2:3 window out of whatever we found
    cw, ch = cut.size
    want = 2 / 3
    if cw / ch > want:
        new_w = int(ch * want)
        x0 = (cw - new_w) // 2
        cut = cut.crop((x0, 0, x0 + new_w, ch))
    else:
        new_h = int(cw / want)
        y0 = (ch - new_h) // 2
        cut = cut.crop((0, y0, cw, y0 + new_h))
    return cut.resize((256, 384), Image.LANCZOS)


def paint_art():
    made = []
    for board in ("warrior", "empire", "legend"):
        felt = os.path.join(ART, "felt-%s.png" % board)
        if os.path.exists(felt):
            im = Image.open(felt).convert("RGB")
            im = im.resize((720, 720), Image.LANCZOS)
            made.append(write(im, "felt-%s.jpg" % board) and os.path.join(OUT, "felt-%s.jpg" % board))
        back = os.path.join(ART, "back-%s.png" % board)
        if os.path.exists(back):
            card = trim_card(Image.open(back))
            made.append(write(card, "back-%s.jpg" % board))
    return made


def main():
    os.makedirs(OUT, exist_ok=True)
    files = paint_frames() + paint_shaded() + paint_art()
    print("wrote %d files" % len(files))
    for path in files:
        print("  %-26s %6d bytes" % (os.path.basename(path), os.path.getsize(path)))


if __name__ == "__main__":
    main()
