"""Measure the star badge on the shipped seat frames, and the level disc it must
carry, so the level number can be drawn on the very star his art paints.

  · the star is the brightest white blob inside the plate's left cap; it is found
    by brightness + saturation and reported as a canvas box and centre.
  · the purple level disc (t-level-*.png) is measured the same way, so a number
    can be placed on it instead.
"""
import sys

import numpy as np
from PIL import Image

ASSETS = r"D:\shelem\backend\cmd\play\web\assets\ui-t"


def blobs(path, box, test, label):
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float64)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = np.max(a[..., :3], 2) - np.min(a[..., :3], 2)
    m = np.zeros(lum.shape, bool)
    m[box[1]:box[3], box[0]:box[2]] = True
    m &= (al > 60) & test(lum, sat, r, g, b)
    ys, xs = np.nonzero(m)
    if len(xs) < 20:
        print(f"{label}: nothing found in {box}")
        return
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()
    W, H = a.shape[1], a.shape[0]
    print(f"{label}: n={m.sum()} canvas box=({x0},{y0})-({x1},{y1}) "
          f"size={x1-x0+1}x{y1-y0+1} centre=({(x0+x1)/2:.1f},{(y0+y1)/2:.1f}) "
          f"in W units=({(x0+x1)/2/W:.5f},{(y0+y1)/2/H*W:.5f}) "
          f"size W units={(x1-x0+1)/W:.5f}x{(y1-y0+1)/W:.5f}")
    for k in (25, 50, 75, 90):
        print(f"   p{k}: x={np.percentile(xs, 100-k):.0f}..{np.percentile(xs, k):.0f} "
              f"y={np.percentile(ys, 100-k):.0f}..{np.percentile(ys, k):.0f}")


def star_test(metal):
    if metal == "silver":
        return lambda lum, sat, r, g, b: (lum > 175) & (sat < 40)
    return lambda lum, sat, r, g, b: (r > 175) & (g > 130) & (b < g - 45)


for metal, box in (("silver", (80, 380, 210, 471)), ("gold", (74, 378, 204, 471))):
    blobs(f"{ASSETS}\\sf-{metal}.png", box, star_test(metal), f"sf-{metal} star")

for n in (18, 21, 24, 32):
    blobs(f"{ASSETS}\\t-level-{n}.png", (0, 0, 50, 50),
          lambda lum, sat, r, g, b: (b > r + 20) & (b > 60), f"level-{n} disc")
