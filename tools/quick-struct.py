# -*- coding: utf-8 -*-
"""Exact bounds of the quick plate's lens + its «۱۰۰» glyph.

Quick plate occupies ref x 114..270, y 1162..1320 (avatar box from bid-geo.json).
The lens (dark disc with bronze rim) is centred ~(211.5, 1241) r~86.
The glyph sits inside it and must be cleared because JS writes a dynamic value.
"""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
L, T, SW = 37, 812, 1007
gold = (a[..., 0] > 145) & (a[..., 1] > 105) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 50)

# work in a box around the lens only
Y0, Y1, X0, X1 = 1150, 1332, 108, 276
g = gold[Y0:Y1 + 1, X0:X1 + 1]
lum = a[Y0:Y1 + 1, X0:X1 + 1].mean(axis=2)
h, w = g.shape
print("box", w, "x", h, "ref x %d..%d y %d..%d" % (X0, X1, Y0, Y1))

# find the rim: gold pixels that form the disc boundary. Use the centroid of the
# outermost connected ring via a coarse circle fit (least squares on the extreme
# gold pixels in each direction).
ys, xs = np.where(g)
print("gold px in box", len(ys))
# The rim is the largest-gold-count band; the glyph is the interior cluster.
# Split by distance from box centre first.
c0y, c0x = (Y0 + Y1) / 2 - Y0, (X0 + X1) / 2 - X0
r = np.hypot(ys - c0y, xs - c0x)
print("radial histogram (r: count)")
for r0 in range(0, int(r.max()) + 1, 8):
    m = (r >= r0) & (r < r0 + 8)
    print("  r %3d-%3d : %4d" % (r0, r0 + 7, int(m.sum())))
