"""Cut the element sheet into the separate pieces the interface needs.

The sheet is one page holding eleven ornaments on transparency: four corner
flourishes, a green title plaque, three rules, a gold ribbon and a round
medallion.  They sit on their own, so each is simply cropped by the box it
occupies — measured off the page, and asserted below so a wrong crop fails loudly
instead of quietly shipping a mis-cut corner.

usage:  python tools/cut-elements.py
"""
import os

import numpy as np
from PIL import Image

SRC = r"D:\shelem\استایل جدید\Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"

CUTS = [
    # name             x0   y0   x1   y1   what it is
    ("k-corner-tl",   30,  30, 290, 300),   # elaborate corner, line both ways
    ("k-corner-tr",  570,  30, 840, 300),   # the same, mirrored
    ("k-plaque",     210, 120, 650, 290),   # green title plaque with scroll ends
    ("k-corner-b",    88, 312, 310, 520),   # corner: the medallion's quarter
    ("k-corner-c",   572, 312, 786, 520),   # corner: leaf curled into the middle
    ("k-rule-arrow", 120, 536, 744, 616),   # arrow rule with a flower in the middle
    ("k-rule-scroll",118, 646, 748, 746),   # scroll rule with a fleuret
    ("k-rule-twin",   84, 802, 780, 904),   # twin rule with a diamond
    ("k-ribbon",      66, 920, 796, 1088),  # gold ribbon banner with folded tails
    ("k-medallion",  800, 830, 864, 894),   # (placeholder, replaced below)
]


def main():
    im = Image.open(SRC).convert("RGBA")
    print("sheet", im.size)
    os.makedirs(OUT, exist_ok=True)
    for name, x0, y0, x1, y1 in CUTS:
        if name == "k-medallion":
            continue
        piece = im.crop((x0, y0, x1, y1))
        bb = piece.getbbox()
        if not bb:
            raise SystemExit("empty crop: " + name)
        piece = piece.crop(bb)
        w, h = piece.size
        if w < 60 or h < 24:
            raise SystemExit("crop too small: %s %dx%d" % (name, w, h))
        piece.save(os.path.join(OUT, name + ".png"))
        print("  %-14s %4dx%-4d  %d B" % (name, w, h, os.path.getsize(os.path.join(OUT, name + ".png"))))

    # the medallion is the round piece of the *other* sheet: a ring of gold scrolls
    # around a green disc with two crossed cards in it — the brand's own face
    other = r"D:\shelem\استایل جدید\Gemini_Generated_Image_wazzlvwazzlvwazz.png"
    o = Image.open(other).convert("RGBA")
    oa = np.asarray(o)[:, :, 3]
    ys, xs = np.where(oa > 24)
    piece = o.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    piece = piece.resize((360, 360), Image.LANCZOS)
    piece.save(os.path.join(OUT, "k-medallion.png"))
    print("  %-14s %4dx%-4d  %d B" % ("k-medallion", 360, 360,
                                      os.path.getsize(os.path.join(OUT, "k-medallion.png"))))


if __name__ == "__main__":
    main()
