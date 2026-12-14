# -*- coding: utf-8 -*-
"""Radial profile of the quick lens about its true centre: interior radius,
gold rim band, and the glyph's angular whiteness (it reaches the rim)."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
lum = a.mean(axis=2)
gold = (a[..., 0] > 145) & (a[..., 1] > 105) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 50)
Y0, Y1, X0, X1 = 1130, 1350, 90, 330
sub, gl = lum[Y0:Y1 + 1, X0:X1 + 1], gold[Y0:Y1 + 1, X0:X1 + 1]
yy, xx = np.mgrid[Y0:Y1 + 1, X0:X1 + 1]
cy, cx = 1240.63, 210.30
r = np.hypot(yy - cy, xx - cx)
for lo in range(0, 110, 6):
    m = (r >= lo) & (r < lo + 6)
    if m.any():
        print("r %3d-%3d : lum %6.1f  gold %% %5.1f  bright>150 %% %5.1f  dark<45 %% %5.1f" %
              (lo, lo + 5, sub[m].mean(), 100 * gl[m].mean(),
               100 * (sub > 150)[m].mean(), 100 * (sub < 45)[m].mean()))
