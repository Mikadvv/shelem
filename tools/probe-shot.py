# -*- coding: utf-8 -*-
"""Find the app's real bounds inside the raw shot (light ground vs dark page)
so the crop factor can be verified."""
from PIL import Image
import sys

p = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\docs\screens\t-p7.png"
im = Image.open(p).convert("RGB")
W, H = im.size
px = im.load()
print("shot", W, H)


def rowruns(y, pred, minlen=8):
    out = []; s = None
    for x in range(0, W):
        d = pred(*px[x, y])
        if d and s is None:
            s = x
        elif not d and s is not None:
            out.append((s, x - 1)); s = None
    if s is not None:
        out.append((s, W - 1))
    return [(a, b) for a, b in out if b - a >= minlen]


grey = lambda r, g, b: (r + g + b) / 3.0 > 90
dark = lambda r, g, b: (r + g + b) / 3.0 < 45

for y in (120, 400, 700, 1000, 1150):
    print("y=%-5d grey %s" % (y, rowruns(y, grey)))
for x in (200, 444, 700):
    col = []
    s = None
    for y in range(H):
        d = grey(*px[x, y])
        if d and s is None:
            s = y
        elif not d and s is not None:
            col.append((s, y - 1)); s = None
    if s is not None:
        col.append((s, H - 1))
    print("x=%-5d grey col runs %s" % (x, [c for c in col if c[1] - c[0] >= 8]))
print("corner pixels:", px[5, 5], px[W - 6, 5], px[5, H - 6], px[W - 6, H - 6])
