# -*- coding: utf-8 -*-
"""Fit the quick lens exactly: the dark disc's boundary, excluding the glyph."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
lum = a.mean(axis=2)

Y0, Y1, X0, X1 = 1140, 1340, 100, 320
sub = lum[Y0:Y1 + 1, X0:X1 + 1]
yy, xx = np.mgrid[Y0:Y1 + 1, X0:X1 + 1]
gy0, gy1, gx0, gx1 = 1215, 1285, 120, 240          # generous glyph exclusion

cy, cx, R = 1241.0, 211.0, 72.0
for it in range(8):
    r = np.hypot(yy - cy, xx - cx)
    dark = (sub < 55) & (r < R + 14) & (r > R - 22)
    dark &= ~((yy >= gy0) & (yy <= gy1) & (xx >= gx0) & (xx <= gx1))
    pts = np.stack([xx[dark], yy[dark]], 1).astype(np.float64)
    # keep only the outer boundary band of the dark disc
    rr = np.hypot(pts[:, 0] - cx, pts[:, 1] - cy)
    keep = rr > rr.max() - 8
    pts = pts[keep]
    A = np.c_[2 * pts[:, 0], 2 * pts[:, 1], np.ones(len(pts))]
    b = (pts ** 2).sum(1)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    cx, cy = sol[0], sol[1]
    R = float(np.sqrt(sol[2] + cx * cx + cy * cy))
print("fitted dark disc: centre ref (%.2f, %.2f) radius %.2f" % (cx, cy, R))
r = np.hypot(yy - cy, xx - cx)
print("dark(<55) fraction inside r<R-4 : %.4f" %
      ((sub < 55)[r < R - 4].mean()))
print("dark(<55) fraction in R-2..R+2 : %.4f" % ((sub < 55)[(r >= R - 2) & (r <= R + 2)].mean()))
print("bright(>120) fraction in R-2..R+2: %.4f" %
      ((sub > 120)[(r >= R - 2) & (r <= R + 2)].mean()))
for lo, hi in [(0, 20), (20, 40), (40, 55), (55, 62), (62, 68), (68, 74), (74, 80), (80, 86)]:
    m = (r >= lo) & (r < hi)
    if m.any():
        print("  r %2d-%2d : lum mean %6.1f  bright>120 frac %.3f" %
              (lo, hi - 1, sub[m].mean(), (sub > 120)[m].mean()))
