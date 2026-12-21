# -*- coding: utf-8 -*-
"""Measure the interior window and the plate of the seat frame art.

The seat frame is his art (frame.png, cut per metal).  What the table needs to
know is where the *inside* is — the photo window — and where the name plate's
field is, so the avatar and the auction pill are drawn on his pixels and not
beside them.  Everything is printed as a fraction of the 415x471 canvas, which
is exactly how the CSS expresses it.

    python tools/sf-geo.py
"""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-t"


def load(name):
    a = np.asarray(Image.open(D + "\\" + name).convert("RGBA")).astype(np.int16)
    return a


def frac(v, total):
    return round(v / total, 5)


def report(name):
    a = load(name)
    h, w = a.shape[:2]
    al = a[..., 3]
    op = al > 40

    ys, xs = np.nonzero(op)
    print(f"\n== {name}  {w}x{h}")
    print("  ink bbox x %d..%d  y %d..%d" % (xs.min(), xs.max(), ys.min(), ys.max()))

    # the window: the biggest transparent region that is fully enclosed by ink.
    # Flood from the border over transparent pixels; what stays transparent is
    # the hole.
    from collections import deque
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not op[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if not op[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and not op[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    hole = ~op & ~seen
    print("  hole px", int(hole.sum()))
    if hole.any():
        hy, hx = np.nonzero(hole)
        x0, x1, y0, y1 = hx.min(), hx.max(), hy.min(), hy.max()
        print("  hole bbox x %d..%d (%d) y %d..%d (%d)" % (x0, x1, x1 - x0 + 1, y0, y1, y1 - y0 + 1))
        print("  hole frac left %.5f top %.5f w %.5f h %.5f" %
              (frac(x0, w), frac(y0, h), frac(x1 - x0 + 1, w), frac(y1 - y0 + 1, h)))
        # the part of the hole that is a plain rectangle, sampled by rows
        rows = hole.sum(axis=1)
        full = np.nonzero(rows > (x1 - x0) * 0.9)[0]
        print("  hole rows >=90%% wide: %d..%d" % (full.min(), full.max()))
        cols = hole.sum(axis=0)
        tall = np.nonzero(cols > (full.max() - full.min()) * 0.9)[0]
        print("  hole cols >=90%% tall: %d..%d" % (tall.min(), tall.max()))

    # the name plate: the dark navy band at the bottom third
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    navy = op & (b > r + 8) & (b > 40) & (r < 120)
    band = navy[int(h * 0.60):]
    if band.any():
        by, bx = np.nonzero(band)
        by = by + int(h * 0.60)
        print("  plate navy bbox x %d..%d  y %d..%d" % (bx.min(), bx.max(), by.min(), by.max()))
        print("  plate frac left %.5f top %.5f w %.5f h %.5f" %
              (frac(bx.min(), w), frac(by.min(), h), frac(bx.max() - bx.min() + 1, w),
               frac(by.max() - by.min() + 1, h)))

    # warm/gold ink of the icons in the bottom band, split left/right of centre
    gold = op & (r > 150) & (g > 110) & (b < 130) & (r > b + 40)
    for side, sel in (("left", slice(0, w // 2)), ("right", slice(w // 2, w))):
        sub = gold[int(h * 0.70):, sel]
        if sub.any():
            iy, ix = np.nonzero(sub)
            iy = iy + int(h * 0.70)
            if side == "right":
                ix = ix + w // 2
            print("  gold ink %-5s x %d..%d  y %d..%d" % (side, ix.min() + (0 if side == "left" else 0), ix.max(), iy.min(), iy.max()))


for n in ("sf-silver-clean.png", "sf-gold-clean.png"):
    report(n)