# -*- coding: utf-8 -*-
"""Separate the quick plate's rim from its «۱۰۰» glyph using a fitted centre."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
L, T, SW = 37, 812, 1007
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
gold = (a[..., 0] > 145) & (a[..., 1] > 105) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 50)

Y0, Y1, X0, X1 = 1150, 1332, 108, 276
g = gold[Y0:Y1 + 1, X0:X1 + 1]
ys, xs = np.where(g)
gy, gx = ys + Y0, xs + X0          # global ref coords

# Disc centre: from the earlier zoom the lens spans ref x ~126..297, y ~1156..1327
# -> centre ~ (211.5, 1241.5).  Refine by minimising the variance of the rim
# radius: the rim is the gold band at the largest radii, so first take the
# centroid of gold, then iterate on the outer envelope.
cy, cx = 1241.5, 211.5
for it in range(12):
    r = np.hypot(gy - cy, gx - cx)
    outer = r > r.max() * 0.94
    pts = np.stack([gx[outer], gy[outer]], 1).astype(np.float64)
    # algebraic circle fit (Kasa)
    A = np.c_[2 * pts[:, 0], 2 * pts[:, 1], np.ones(len(pts))]
    b = (pts ** 2).sum(1)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    cx, cy = sol[0], sol[1]
    R = np.sqrt(sol[2] + cx * cx + cy * cy)
print("fitted centre ref (%.1f, %.1f)  rim radius %.1f" % (cx, cy, R))

r = np.hypot(gy - cy, gx - cx)
rim = r > R - 9
glyph = ~rim
print("rim px %d, glyph px %d" % (int(rim.sum()), int(glyph.sum())))
gy2, gx2 = gy[glyph], gx[glyph]
print("glyph bbox ref x %d..%d  y %d..%d  (%dx%d)" %
      (gx2.min(), gx2.max(), gy2.min(), gy2.max(),
       gx2.max() - gx2.min() + 1, gy2.max() - gy2.min() + 1))
print("glyph radial %.1f..%.1f" % (r[glyph].min(), r[glyph].max()))
print("sheet fractions: left %.4f top %.4f w %.4f h %.4f" %
      ((gx2.min() - L) / SW, (gy2.min() - T) / SW,
       (gx2.max() - gx2.min() + 1) / SW, (gy2.max() - gy2.min() + 1) / SW))
# plate interior field colour (non-gold inside the rim)
yy, xx = np.mgrid[Y0:Y1 + 1, X0:X1 + 1]
rad = np.hypot(yy - cy, xx - cx)
field = (~g) & (rad < R - 10)
print("interior median", np.median(a[Y0:Y1 + 1, X0:X1 + 1][field], axis=0).round(1),
      "px", int(field.sum()))
