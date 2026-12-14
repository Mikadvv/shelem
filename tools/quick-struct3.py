# -*- coding: utf-8 -*-
"""Quick plate: centre from extremes, then rim vs glyph by radius."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
L, T, SW = 37, 812, 1007
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
gold = (a[..., 0] > 145) & (a[..., 1] > 105) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 50)

Y0, Y1, X0, X1 = 1150, 1332, 108, 276
g = gold[Y0:Y1 + 1, X0:X1 + 1]
ys, xs = np.where(g)
gy, gx = ys + Y0, xs + X0
print("gold bbox ref x %d..%d  y %d..%d" % (gx.min(), gx.max(), gy.min(), gy.max()))

# column/row profiles of gold to see rim vs glyph structure
print("per-column gold count (ref x): count")
for x in range(X0, X1 + 1, 4):
    print("  x%4d  %3d" % (x, int(gold[Y0:Y1 + 1, x].sum())))
