# -*- coding: utf-8 -*-
"""Scan-based element bounds for the reference bid sheet (03-auction-150.png)."""
import os
import numpy as np
from PIL import Image

D = "D:\\shelem\\docs\\screens\\reference"
a = np.asarray(Image.open(os.path.join(D, "03-auction-150.png")).convert("RGB")).astype(np.int16)
H, W, _ = a.shape
R, G, B = a[..., 0], a[..., 1], a[..., 2]

gold = (R > 150) & (G > 110) & (B < 150) & (R - B > 55)
green = (G > 110) & (G - R > 30) & (G - B > 30)

def bounds(mask, x0, x1, y0, y1, tag):
    m = mask[y0:y1, x0:x1]
    ys = np.where(m.sum(axis=1) > 2)[0]
    xs = np.where(m.sum(axis=0) > 2)[0]
    if not len(ys):
        print("  %-22s none" % tag); return None
    bx = (x0 + xs.min(), x0 + xs.max(), x0 + int(round(xs.mean())))
    by = (y0 + ys.min(), y0 + ys.max())
    print("  %-22s x %4d..%4d (c %4d w %3d)   y %4d..%4d (h %3d)" % (
        tag, bx[0], bx[1], bx[2], bx[1] - bx[0] + 1, by[0], by[1], by[1] - by[0] + 1))
    return bx[0], bx[1], by[0], by[1]

print("=== 03-auction-150.png — element bounds ===")
print("\n-- header band & frame")
bands = []
# gold frame: scan each of 1080 columns for first gold pixel from the left in 750..1700
print("\n-- full-width scans every 10px of y 1150..1620, per-element windows")
for tag, (x0, x1) in [("L4 disc(x100..190)", (90, 200)), ("L3 minus(200..340)", (200, 345))]:
    pass

print("\nrow-by-row mask spans (y 1160..1620, step 5):")
for y in range(1160, 1625, 5):
    spans = []
    for mask, nm in ((gold, "gold"), (green, "grn")):
        row = mask[y]
        idx = np.where(row)[0]
        if len(idx) == 0:
            continue
        # group
        groups = []
        s = idx[0]; p = idx[0]
        for i in idx[1:]:
            if i - p > 6:
                groups.append((s, p)); s = i
            p = i
        groups.append((s, p))
        for g0, g1 in groups:
            if g1 - g0 > 8:
                spans.append("%s %d..%d" % (nm, g0, g1))
    if spans:
        print("  y=%4d  %s" % (y, " | ".join(spans)))
