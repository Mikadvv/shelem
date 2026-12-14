# -*- coding: utf-8 -*-
"""Remove the baked sample number inside bid-cart.png (his cartouche layer).

Per-row horizontal lerp fill: for every masked pixel, blend between the nearest
clean pixels on its left and right in the same row. The cartouche plate is a
mostly-horizontal gradient, so this leaves the plate untouched and erases only
the digits and their dark outline.
"""
import numpy as np
from PIL import Image

SRC = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-cart.png"
DST = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bs-cart.png"

im = Image.open(SRC).convert("RGBA")
a = np.asarray(im).astype(np.float64)
H, W = a.shape[:2]
R, G, B, A = a[..., 0], a[..., 1], a[..., 2], a[..., 3]

# gold digits (+ their dark outline): bright warm ink
gold = (R > 105) & (R - B > 40) & (G > 70)
# keep only the interior so the gold rim of the plate is never touched
inner = np.zeros((H, W), bool)
inner[12:H - 12, 16:W - 16] = True
m = gold & inner
print("gold px in interior:", int(m.sum()))

# grow the mask 2px so the anti-aliased/dark halo of the glyphs goes too
g = m.copy()
for _ in range(2):
    g = g | np.roll(g, 1, 0) | np.roll(g, -1, 0) | np.roll(g, 1, 1) | np.roll(g, -1, 1)
g &= inner
print("mask px after grow:", int(g.sum()))

out = a.copy()
idx = np.arange(W)
for y in range(H):
    row = g[y]
    if not row.any():
        continue
    xs = np.where(row)[0]
    # group into runs
    runs = []
    s = xs[0]
    p = xs[0]
    for x in xs[1:]:
        if x == p + 1:
            p = x
        else:
            runs.append((s, p))
            s, p = x, x
    runs.append((s, p))
    for (x0, x1) in runs:
        li, ri = x0 - 1, x1 + 1
        if li < 0 or ri >= W:
            continue
        vl = a[y, li]
        vr = a[y, ri]
        for x in range(x0, x1 + 1):
            t = (x - li) / float(ri - li)
            out[y, x, 0:3] = vl[0:3] * (1 - t) + vr[0:3] * t

# 1px horizontal smoothing inside the mask to kill any seam
sm = out.copy()
for y in range(H):
    row = g[y]
    if not row.any():
        continue
    xs = np.where(row)[0]
    for x in xs:
        if 0 < x < W - 1:
            sm[y, x, 0:3] = (out[y, x - 1, 0:3] + out[y, x, 0:3] * 2 + out[y, x + 1, 0:3]) / 4.0
out[g] = sm[g]
out[..., 3] = A

Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA").save(DST)
print("wrote", DST, out.shape)
