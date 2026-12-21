# -*- coding: utf-8 -*-
"""Cut the real elements out of the Gemini element sheets.

The sheets are photographs of a UI kit laid out on one canvas, not sprites with
alpha, so every element is a rectangle crop. Two consequences shape this file:

* A crop has to be checked by eye before it is trusted. `--sheet` prints a
  contact strip of what a given table produced, which is far cheaper than
  guessing coordinates twice.
* Crops keep the sheet's background behind them unless it is knocked out. Where
  an element will sit on our own dark panel (buttons, frames) that background is
  a pale studio grey and shows as a halo, so those are cut with a flood-fill
  alpha pass; where it will sit on the felt photo it does not matter.

Sources are the originals in Downloads — never the downscaled copies in
.tmp-assets/gem, which are only for looking at.
"""
import argparse
import os

from PIL import Image, ImageFilter

SRC = r"C:\Users\atiye\Downloads"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"

# sheet key -> original filename
SHEETS = {
    "chrome1": "Gemini_Generated_Image_h6r5tah6r5tah6r5.png",
    "chrome2": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (1).png",
    "chrome3": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png",
    "cards":   "Gemini_Generated_Image_r7ahgrr7ahgrr7ah (1).jpeg",
    "felt":    "Gemini_Generated_Image_wazzlvwazzlvwazz.png",
    "brand":   "Gemini_Generated_Image_gwfkc7gwfkc7gwfk.jpeg",
    "gate":    "Gemini_Generated_Image_gm1n3wgm1n3wgm1n (1).jpeg",
    "lobby":   "Gemini_Generated_Image_gm1n3wgm1n3wgm1n (2).jpeg",
    "tables":  "Gemini_Generated_Image_gm1n3wgm1n3wgm1n (3).jpeg",
    "match":   "Gemini_Generated_Image_7mxngn7mxngn7mxn.jpeg",
    "pin":     "Gemini_Generated_Image_mygpaymygpaymygp.jpeg",
    # the cleanest element sheet: corners, banner, dividers and a ribbon, all
    # well separated on the pale grey
    "elems":   "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png",
    # the logo sheet: one big mark plus a second wordmark below it
    "logos":   "Gemini_Generated_Image_eqvzjveqvzjveqvz.png",
}

# name -> (sheet, x0, y0, x1, y1) as fractions of that sheet's own size, so a
# re-download at a different resolution still crops the same element.
# `cut=True` knocks the studio background out to alpha.
ELEMENTS = {}


def add(name, sheet, x0, y0, x1, y1, cut=False):
    ELEMENTS[name] = (sheet, x0, y0, x1, y1, cut)


# ---- chrome sheet 2: the ornate set (fractions measured off the 735x980 view)
# The first pass at `orn-corner` reached a fifth of the way down the sheet and
# collected the whole column of banners below the corner. Measured off a 3x
# zoom of the top-left corner instead.
add("orn-corner",     "chrome2", 0.042, 0.198, 0.230, 0.300)
add("orn-divider",    "chrome2", 0.700, 0.370, 0.955, 0.400)
add("orn-bar-diamond","chrome2", 0.450, 0.355, 0.640, 0.385)
add("orn-medallion",  "chrome2", 0.330, 0.375, 0.640, 0.620)
add("orn-banner",     "chrome2", 0.290, 0.225, 0.720, 0.290)
add("orn-button",     "chrome2", 0.115, 0.288, 0.390, 0.330)
add("orn-button2",    "chrome2", 0.390, 0.295, 0.640, 0.335)
add("orn-plate",      "chrome2", 0.040, 0.520, 0.320, 0.600)
add("orn-plate-tall", "chrome2", 0.510, 0.625, 0.700, 0.780)
add("orn-round",      "chrome2", 0.640, 0.845, 0.790, 0.960)

# ---- chrome sheet 1: the flatter set
add("btn-green",      "chrome1", 0.045, 0.503, 0.345, 0.548)
add("btn-gold",       "chrome1", 0.385, 0.503, 0.630, 0.548)
add("btn-blue",       "chrome1", 0.045, 0.583, 0.345, 0.628)
add("btn-red",        "chrome1", 0.385, 0.583, 0.630, 0.628)
add("bar-empty",      "chrome1", 0.385, 0.058, 0.630, 0.100)
add("bar-green",      "chrome1", 0.660, 0.058, 0.890, 0.100)

# ---- the clean element sheet: the corner brackets, banner, rules and ribbon.
# This is the sheet the whole ornament language comes from, and the elements are
# comfortably apart on it, so these are plain rectangles. Fractions are of the
# sheet's own 865x1152.
add("e-corner-full",  "elems", 0.010, 0.018, 0.350, 0.232)
add("e-corner-lt",    "elems", 0.010, 0.235, 0.355, 0.400)
add("e-corner-rt",    "elems", 0.630, 0.235, 0.995, 0.400)
add("e-banner-green", "elems", 0.245, 0.078, 0.750, 0.205)
add("e-rule-flower",  "elems", 0.130, 0.425, 0.855, 0.505)
add("e-rule-scroll",  "elems", 0.130, 0.535, 0.855, 0.618)
add("e-rule-twin",    "elems", 0.100, 0.635, 0.880, 0.722)
add("e-ribbon",       "elems", 0.070, 0.760, 0.935, 0.930)
add("e-pin",          "elems", 0.690, 0.115, 0.775, 0.170)

# ---- grounds and marks
add("felt-damask",    "felt",    0.03, 0.03, 0.97, 0.97)


def cut_alpha(im, near=64, feather=0.7, trim=True):
    """Knock the studio background out, then trim to what is left.

    The sheets are shot on a mottled pale grey, so this does NOT flood fill: a
    fill from the border leaks through the grain and out again, and the first
    attempt at it returned a mask that was 99% opaque. Instead every pixel is
    keyed on its distance from the *sampled border colour*, with a soft ramp so
    the edge is not a staircase, and the result is trimmed to its own bounding
    box because a 600 px transparent margin is 900 KB of nothing.
    """
    im = im.convert("RGB")
    w, h = im.size
    px = im.load()
    # the modal colour around the outer 4 px ring: that is the backdrop
    ring = []
    for x in range(w):
        for y in list(range(4)) + list(range(h - 4, h)):
            ring.append(px[x, y])
    for y in range(4, h - 4):
        for x in list(range(4)) + list(range(w - 4, w)):
            ring.append(px[x, y])
    ref = tuple(sum(c[i] for c in ring) // len(ring) for i in range(3))

    mask = Image.new("L", (w, h))
    mpx = mask.load()
    lo, hi = near * 0.55, near
    for y in range(h):
        for x in range(w):
            c = px[x, y]
            d = abs(c[0] - ref[0]) + abs(c[1] - ref[1]) + abs(c[2] - ref[2])
            if d <= lo:
                mpx[x, y] = 0
            elif d >= hi:
                mpx[x, y] = 255
            else:
                mpx[x, y] = int(255 * (d - lo) / (hi - lo))
    if feather:
        mask = mask.filter(ImageFilter.GaussianBlur(feather))
    out = im.convert("RGBA")
    out.putalpha(mask)
    if trim:
        box = mask.point(lambda v: 255 if v > 24 else 0).getbbox()
        if box:
            out = out.crop(box)
    return out


def crop(spec):
    sheet, x0, y0, x1, y1, do_cut = spec
    path = os.path.join(SRC, SHEETS[sheet])
    im = Image.open(path)
    w, h = im.size
    box = (int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))
    piece = im.crop(box)
    return cut_alpha(piece) if do_cut else piece.convert("RGBA")


def contact(names, path, cell=180):
    """A strip of what was just cut, so a wrong box is obvious in one look."""
    ims = [(n, crop(ELEMENTS[n])) for n in names]
    if not ims:
        return None
    rows, cols = len(ims), 1
    sheet = Image.new("RGB", (cols * cell, rows * cell), (10, 26, 21))
    for i, (n, im) in enumerate(ims):
        t = im.copy()
        t.thumbnail((cell - 12, cell - 12), Image.LANCZOS)
        sheet.paste(t, (6, i * cell + 6), t)
    sheet.save(path, "JPEG", quality=84, optimize=True)
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="element names to write")
    ap.add_argument("--contact", action="store_true", help="write a contact strip instead")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--max", type=int, default=280,
                    help="longest side of a written element; these are shown at "
                         "40-260 px, so a 600 px copy is bytes nobody renders")
    args = ap.parse_args()

    if args.list:
        for name in sorted(ELEMENTS):
            print(" ", name, ELEMENTS[name][0])
        return
    names = args.only or sorted(ELEMENTS)
    if args.contact:
        out = r"D:\shelem\.tmp-assets\gem-contact.jpg"
        contact(names, out)
        print("contact:", out, os.path.getsize(out) // 1024, "KB")
        return
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        im = crop(ELEMENTS[name])
        # a tiled ground is the one exception: it is repeated across a whole
        # table, so it keeps enough resolution to survive 2x device pixels
        cap = 512 if name.startswith("felt") else args.max
        im.thumbnail((cap, cap), Image.LANCZOS)
        path = os.path.join(OUT, name + ".png")
        im.save(path, optimize=True)
        print("  %-18s %-9s %sx%s  %d KB"
              % (name, ELEMENTS[name][0], im.size[0], im.size[1],
                 os.path.getsize(path) // 1024))


if __name__ == "__main__":
    main()
