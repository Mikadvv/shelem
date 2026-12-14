# -*- coding: utf-8 -*-
"""Where the frame's furniture is: the name capsule, the mic lens, the red lamp.

Prints the fraction (of the 415x471 canvas) of every piece the table has to
align text or icons with, so the CSS never guesses.
"""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-t"


def f(v, t):
    return round(float(v) / t, 5)


def blobs(mask, minpx=120):
    """4-connected components as (x0,x1,y0,y1,n) tuples."""
    h, w = mask.shape
    seen = np.zeros((h, w), bool)
    out = []
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or seen[sy, sx]:
                continue
            stack = [(sy, sx)]
            seen[sy, sx] = True
            ys = []
            xs = []
            while stack:
                y, x = stack.pop()
                ys.append(y)
                xs.append(x)
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            if len(ys) >= minpx:
                out.append((min(xs), max(xs), min(ys), max(ys), len(ys)))
    return sorted(out, key=lambda t: -t[4])


for name in ("sf-silver-clean.png", "sf-gold-clean.png"):
    a = np.asarray(Image.open(D + "\\" + name).convert("RGBA")).astype(np.int16)
    h, w = a.shape[:2]
    al = a[..., 3]
    op = al > 60
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    print(f"\n== {name} {w}x{h}")

    navy = op & (b > r + 10) & (b > 45) & (r < 130) & (b < 190)
    navy[: int(h * 0.70)] = False
    for (x0, x1, y0, y1, n) in blobs(navy, 400)[:3]:
        print("  capsule x %d..%d y %d..%d (%d px)" % (x0, x1, y0, y1, n))
        print("    frac left %.5f top %.5f w %.5f h %.5f" % (f(x0, w), f(y0, h), f(x1 - x0 + 1, w), f(y1 - y0 + 1, h)))

    # the mic lens: a bright white/grey disc in the bottom-left quadrant
    lens = op & (r > 150) & (g > 150) & (b > 160) & (np.abs(r - b) < 40)
    lens[: int(h * 0.55)] = False
    lens[:, w // 2:] = False
    for (x0, x1, y0, y1, n) in blobs(lens, 60)[:2]:
        print("  mic lens x %d..%d y %d..%d (%d px)  frac left %.5f top %.5f w %.5f h %.5f" %
              (x0, x1, y0, y1, n, f(x0, w), f(y0, h), f(x1 - x0 + 1, w), f(y1 - y0 + 1, h)))

    # the red lamp at the top
    red = op & (r > 150) & (g < 120) & (b < 110) & (r > g + 60)
    for (x0, x1, y0, y1, n) in blobs(red, 40)[:3]:
        print("  red     x %d..%d y %d..%d (%d px)  frac left %.5f top %.5f w %.5f h %.5f" %
              (x0, x1, y0, y1, n, f(x0, w), f(y0, h), f(x1 - x0 + 1, w), f(y1 - y0 + 1, h)))