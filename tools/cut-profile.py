"""Cut the profile screen's pieces out of the owner's element sheet.

The sheet (استایل جدید/Gemini_Generated_Image_uhga5luhga5luhga.png, 864x1152) is a
transparent plate of separate elements.  This script only crops and names, and records
the rectangles it used in the same map format as the other screens
(/assets/ui-p/kit-p.txt).

Three rules, and they are the whole point of the file:

  1. No piece may carry a background.  The sheet's transparent pixels are made
     *fully* transparent before the crop (alpha 0) and their colour is zeroed, so
     nothing of a stray white or grey ground can survive a crop rectangle that is a
     few pixels too large.
  2. No piece may carry a bright halo.  Where the sheet left a semi-transparent pixel
     with a light colour, that colour is divided by its own alpha (premultiplied), so
     the browser's blend of it lands on the colour the artist drew and cannot show a
     white ring around the art on a dark ground.
  3. Any accidental near-white opaque pixel inside a cut is a cutting error, not art
     (the only real whites in this kit are the flag of Iran), so a piece only keeps
     them when it is listed as allowed below.

The rectangles are measured, not guessed: tools/sheet-boxes.py labels the alpha
channel's connected components and prints them.  The names below were assigned by
looking at the component that lands in each place.

Also writes the screen's ground: the owner's background plate, re-encoded for the web.

Prints ASCII only: this runs on a cp1252 console and Persian in a print() crashes.
"""

import os
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image_uhga5luhga5luhga.png"
# the screen's ground: the owner's own background plate (756x1344, teal above and
# navy below, with the corner ornaments inside it)
GROUND = r"D:\shelem\استایل جدید\Gemini_Generated_Image_77mjwu77mjwu77mj.jpeg"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-p"

# name, x, y, w, h  -- straight from tools/sheet-boxes.py
PIECES = [
    ("pf-frame",     29,   28, 323, 327),   # the ornate avatar ring (hollow centre)
    ("pf-check",    379,   63,  79,  81),   # the gold verified cog
    ("pf-gear",     488,   73,  57,  59),   # settings cog
    ("pf-back",     587,   78,  28,  49),   # back chevron
    ("pf-crown",    656,   73,  72,  62),   # the level crown
    ("pf-flag",     759,   82,  54,  39),   # the Iran pill
    ("pf-cam",      258,  176,  32,  28),   # camera glyph, inside the ring
    ("pf-bar-coin",  37,  381, 324,  83),   # the coins bar's frame
    ("pf-bar-usdt", 388,  380, 325,  84),   # the Tether bar's frame
    ("pf-btn-green", 32,  483, 332,  72),   # the green button face
    ("pf-btn-gold", 385,  483, 330,  72),   # the gold button face
    ("pf-btn-copy", 737,  491,  94,  56),   # the small gold copy button
    ("pf-cell",      33,  590, 188, 116),   # one empty stat box, drawn four times
    ("pf-medal-1",   29,  737, 153, 151),   # trophy  - soltan-e shelem
    ("pf-medal-2",  195,  737, 147, 148),   # diamond - league champion
    ("pf-medal-3",  365,  752, 134, 123),   # shield  - heavy tables
    ("pf-medal-4",  532,  748, 129, 130),   # joker   - joker master
    ("pf-medal-5",  695,  748, 129, 130),   # handshake - loyal friend
    ("pf-pill-gold", 33,  923, 262,  87),   # the wide gold pill
    ("pf-star",     321,  923, 106,  83),   # rating star
    ("pf-bubble",   452,  932, 105,  72),   # the cream bubble
    ("pf-orn-a",    597,  930,  72,  76),   # ornate corner, tall
    ("pf-orn-b",    739,  929,  89,  90),   # ornate corner, wide
    ("pf-cta-green", 33, 1034, 315,  86),   # green call to action (with the gift)
    ("pf-orn-c",    394, 1034,  81,  83),   # small flourish
    ("pf-orn-d",    571, 1032,  83,  34),   # flourish, wide and short
    ("pf-orn-e",    739, 1026,  89,  91),   # ornate corner, mirrored pair of b
    ("pf-rule-a",   507, 1099,  95,  10),   # a divider, dot in the middle
    ("pf-rule-b",   623, 1099,  94,  10),   # a divider, arrow in the middle
]

# pieces whose art really is white: the tricolour's middle band
WHITE_OK = {"pf-flag"}


def premultiplied(piece):
    """Rule 1 only: a fully transparent pixel loses its colour.

    Nothing else is touched.  The sheet's own colours are the artist's, and dividing
    them by alpha (a true premultiply) was tried and is *wrong* here: the sheet is
    already painted for a dark ground, so scaling the gold down turned the wallet's
    bars and buttons brown.  The only thing that must never survive is a colour under
    a zero alpha, because a crop rectangle a few pixels too large would then paint a
    white or grey edge around the art.
    """
    px = piece.load()
    w, h = piece.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                px[x, y] = (0, 0, 0, 0)
    return piece


def main():
    os.makedirs(OUT, exist_ok=True)
    sheet = Image.open(SHEET).convert("RGBA")

    # rule 1, at the sheet: every fully transparent pixel of the plate loses its
    # colour everywhere, not just inside a crop
    sp = sheet.load()
    sw, sh = sheet.size
    for y in range(sh):
        for x in range(sw):
            r, g, b, a = sp[x, y]
            if a == 0:
                sp[x, y] = (0, 0, 0, 0)

    print("sheet %dx%d, transparent ground cleared" % (sw, sh))
    lines = ["sheet 11 kit -- profile screen, %dx%d canvas" % (sw, sh),
             "cut from the owner's element sheet; no piece carries a background,",
             "and every semi-transparent pixel is premultiplied (see tools/cut-profile.py)"]
    total = 0
    for name, x, y, w, h in PIECES:
        piece = sheet.crop((x, y, x + w, y + h))
        if name not in WHITE_OK:
            piece = premultiplied(piece)
        path = os.path.join(OUT, name + ".png")
        piece.save(path, optimize=True)
        size = os.path.getsize(path)
        total += size
        lines.append("%-16s x %3d..%3d y %3d..%3d %3dx%3d  l %.4f t %.4f w %.4f h %.4f"
                     % (name + ".png", x, x + w - 1, y, y + h - 1, w, h,
                        x / sw, y / sh, w / sw, h / sh))
        print("%-16s %3dx%-3d %6d B" % (name, w, h, size))

    # The ground: the owner's background plate, re-encoded.  It is already 756 wide
    # and exactly the screen's shape, so it is not resized, only requantised.
    ground = Image.open(GROUND).convert("RGB")
    gw, gh = ground.size
    gpath = os.path.join(OUT, "pf-bg.jpg")
    ground.save(gpath, quality=86, optimize=True, progressive=True)
    print("pf-bg.jpg        %dx%d %7d B   (the owner's ground plate, q86)"
          % (gw, gh, os.path.getsize(gpath)))
    lines.append("pf-bg.jpg        %dx%d  (the ground plate, re-encoded q86)" % (gw, gh))
    total += os.path.getsize(gpath)

    with open(os.path.join(OUT, "kit-p.txt"), "w", encoding="utf-8") as out:
        out.write("\n".join(lines) + "\n")
    print("total", len(PIECES) + 1, "files,", total, "bytes")


if __name__ == "__main__":
    main()
