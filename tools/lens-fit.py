# -*- coding: utf-8 -*-
"""Fit the quick lens precisely, then erase its glyph inside the circle only.

The ring is defined as gold-brown pixels *surrounded* by gold-brown (a
morphological opening), grown a little for its halo.  Everything bright inside
the circle that is not ring and not its halo is the glyph; it is replaced by the
interior's own flat colour.  Ring pixels are never touched, and the mask is
confined to the circle, so neighbouring discs cannot be affected.
"""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
img = src[BY0:1601, BX0:1040].copy()
bh, bw, _ = img.shape
lum = img.mean(axis=2)

# ---- fit the lens circle from the bright rim crossings (ref coords -> frame)
rows = {}
for y in range(1180, 1301, 10):
    seg = lum[y - BY0]
    bright = np.where(seg[100 - BX0:330 - BX0] > 110)[0] + (100 - BX0)
    if len(bright) < 4:
        continue
    # the rim's left crossing and right crossing
    left = bright[bright < 200 - BX0]
    right = bright[bright > 240 - BX0]
    if len(left) and len(right):
        rows[y] = (left.min() + BX0, right.max() + BX0)
print("rim crossings per row:")
for y, (l, r) in rows.items():
    print("   y=%d  x %d..%d  (centre %.1f, half-width %.1f)" % (y, l, r, (l + r) / 2, (r - l) / 2))
if rows:
    xs0 = [l for l, r in rows.values()]
    xs1 = [r for l, r in rows.values()]
    CX = (min(xs0) + max(xs1)) / 2
    R = (max(xs1) - min(xs0)) / 2
    print("outer circle: centre x %.1f  radius %.1f" % (CX, R))
    cols = {}
    for x in range(int(CX) - 60, int(CX) + 61, 10):
        seg = lum[:, x - BX0]
        bright = np.where(seg[1150 - BY0:1340 - BY0] > 110)[0] + (1150 - BY0)
        if len(bright):
            cols[x] = (bright.min() + BY0, bright.max() + BY0)
    top = min(v[0] for v in cols.values())
    bot = max(v[1] for v in cols.values())
    CY = (top + bot) / 2
    print("vertical extent y %d..%d -> centre y %.1f radius %.1f" % (top, bot, CY, (bot - top) / 2))
    np.save(OUT + "lens-fit.npy", np.array([CY, CX, R]))
