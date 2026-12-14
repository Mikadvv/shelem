"""Measure the seat frame art's own furniture.

sf-silver-clean.png is the seat the app paints; the live parts (name plate, mic
lens, rec lamp) are drawn as HTML on the exact rectangle they were erased from,
so those rectangles have to be read off the art itself, not guessed.

Reports, as a percentage of the art's own width, the transparent photo window,
the bottom name plate, and the dark mic lens.

Usage: python tools/sf-geo2.py <sf-silver-clean.png>
"""
import sys

import numpy as np
from PIL import Image


def main(path):
    im = Image.open(path).convert("RGBA")
    W, H = im.size
    a = np.asarray(im, dtype=np.int16)
    al = a[:, :, 3]
    lum = a[:, :, :3].mean(axis=2)
    print(f"{path} {W}x{H}")

    # the photo window: the big transparent hole inside the metal rim
    hole = al < 12
    ys, xs = np.nonzero(hole)
    if len(xs):
        # the hole that touches the centre pixel is the window
        cx, cy = W // 2, H // 2
        if hole[cy, cx]:
            print(f"  transparent at centre: yes")
        x0, x1 = xs.min(), xs.max() + 1
        y0, y1 = ys.min(), ys.max() + 1
        print(f"  all transparent: x {x0}..{x1} y {y0}..{y1}  "
              f"x {100 * x0 / W:.1f}..{100 * x1 / W:.1f}%  y {100 * y0 / H:.1f}..{100 * y1 / H:.1f}%")
        # per-row spans of the window, sampled down the middle
        rows = [r for r in range(H) if hole[r, cx]]
        if rows:
            print(f"  centre-column transparent rows {rows[0]}..{rows[-1]} "
                  f"({100 * rows[0] / H:.1f}..{100 * rows[-1] / H:.1f}%)")
        cols = [c for c in range(W) if hole[cy, c]]
        if cols:
            print(f"  centre-row transparent cols {cols[0]}..{cols[-1]} "
                  f"({100 * cols[0] / W:.1f}..{100 * cols[-1] / W:.1f}%)")

    # the name plate: the dark navy capsule at the bottom, blue-dominant
    navy = (a[:, :, 2] > a[:, :, 1] + 12) & (a[:, :, 2] > 40) & (lum < 150) & (al > 200)
    ys, xs = np.nonzero(navy)
    if len(xs):
        print(f"  navy plate: x {xs.min()}..{xs.max() + 1} y {ys.min()}..{ys.max() + 1} "
              f"-> x {100 * xs.min() / W:.1f}..{100 * (xs.max() + 1) / W:.1f}% "
              f"y {100 * ys.min() / H:.1f}..{100 * (ys.max() + 1) / H:.1f}%")

    # the mic lens: darkest round blob in the lower-left quadrant
    dark = (lum < 60) & (al > 200)
    ys, xs = np.nonzero(dark)
    ll = (xs < W * 0.45) & (ys > H * 0.55)
    if ll.any():
        print(f"  dark lower-left: x {xs[ll].min()}..{xs[ll].max() + 1} y {ys[ll].min()}..{ys[ll].max() + 1} "
              f"-> x {100 * xs[ll].min() / W:.1f}..{100 * (xs[ll].max() + 1) / W:.1f}% "
              f"y {100 * ys[ll].min() / H:.1f}..{100 * (ys[ll].max() + 1) / H:.1f}%")

    # the red rec lamp
    red = (a[:, :, 0] > 150) & (a[:, :, 1] < 90) & (a[:, :, 2] < 90) & (al > 200)
    ys, xs = np.nonzero(red)
    if len(xs):
        print(f"  red lamp: x {xs.min()}..{xs.max() + 1} y {ys.min()}..{ys.max() + 1} "
              f"-> x {100 * xs.min() / W:.1f}..{100 * (xs.max() + 1) / W:.1f}% "
              f"y {100 * ys.min() / H:.1f}..{100 * (ys.max() + 1) / H:.1f}%")


if __name__ == "__main__":
    main(sys.argv[1])
