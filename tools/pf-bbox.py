"""Bounding box of "gold" pixels inside a rect -- for measuring the mock against a render.

    python tools/pf-bbox.py <image> x0 y0 x1 y1 [--r 140 --g 105 --b 135 --d 45]
    python tools/pf-bbox.py <image> x0 y0 x1 y1 --row y      # gold column runs on one row
"""
import sys
import numpy as np
from PIL import Image

img = sys.argv[1]
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
a = np.asarray(Image.open(img).convert("RGB")).astype(np.int16)
sub = a[y0:y1, x0:x1]
r, g, b = sub[..., 0], sub[..., 1], sub[..., 2]
if "--green" in sys.argv:
    gold = (g > r + 25) & (g > 95) & (g > b + 15)
    name = "green"
elif "--bright" in sys.argv:
    gold = (r + g + b) > 420
    name = "bright"
else:
    gold = (r > 140) & (g > 105) & (b < 135) & ((r - b) > 45)
    name = "gold"
ys, xs = np.nonzero(gold)
if len(xs) == 0:
    print("no %s in that rect" % name)
else:
    print("%s bbox x %d..%d  y %d..%d  (w %d h %d, %d px)"
          % (name, x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max(),
             xs.max() - xs.min() + 1, ys.max() - ys.min() + 1, len(xs)))
# column profile: how much gold per column, for reading a rail's edge
cols = gold.sum(axis=0)
nz = np.nonzero(cols > 0)[0]
if len(nz):
    print("columns with gold:", ", ".join("%d:%d" % (x0 + c, cols[c]) for c in nz[::max(1, len(nz) // 24)]))
