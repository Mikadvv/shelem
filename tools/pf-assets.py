"""Measure the profile kit's cuts: alpha bounding box and where the art sits inside
its own box.  Frame sizes have to be read off the art, not guessed.

    python tools/pf-assets.py
"""
import os
from PIL import Image

DIR = r"D:\shelem\backend\cmd\play\web\assets\ui-p"
NAMES = [
    "pf-frame.png", "pf-f-hero.png", "pf-f-wide.png", "pf-f-plain.png", "pf-f-plain-s.png",
    "pf-check.png", "pf-crown.png", "pf-btn-copy.png", "pf-bar-coin.png", "pf-bar-usdt.png",
    "pf-medal-1.png", "pf-medal-5.png", "pf-back.png", "pf-gear.png",
]


def bbox(im):
    a = im.getchannel("A")
    return a.getbbox()


def disc(im):
    """the widest run of alpha at the vertical middle and the x extent of the widest
    row -- i.e. the visible circle inside the box, when the art is a ring"""
    a = im.getchannel("A")
    w, h = a.size
    px = a.load()
    best = (0, 0, 0)
    for y in range(h):
        x0 = None
        x1 = None
        for x in range(w):
            if px[x, y] > 8:
                if x0 is None:
                    x0 = x
                x1 = x
        if x0 is not None and (x1 - x0) > best[0]:
            best = (x1 - x0 + 1, x0, y)
    return best


for n in NAMES:
    p = os.path.join(DIR, n)
    if not os.path.exists(p):
        print(f"{n:22s} MISSING")
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    bb = bbox(im)
    line = f"{n:22s} {w:4d}x{h:<4d} alpha-bbox {bb}"
    if n == "pf-frame.png":
        widest, x0, y = disc(im)
        line += f"  widest-row {widest}px at x{x0} y{y}"
    print(line)
