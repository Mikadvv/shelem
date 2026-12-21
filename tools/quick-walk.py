# -*- coding: utf-8 -*-
"""Walk the horizontal and vertical lines through the quick lens mine and print
luminance so its geometry is read off directly."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
lum = a.mean(axis=2)
for y in (1200, 1241, 1280):
    row = lum[y, 90:340:5]
    print("row y=%d (x 90..340 step 5):" % y)
    print("   " + " ".join("%3d" % v for v in row))
    print("   " + " ".join("%3d" % x for x in range(90, 340, 5)))
for x in (160, 211, 260):
    col = lum[1120:1360:8, x]
    print("col x=%d (y 1120..1360 step 8):" % x)
    print("   " + " ".join("%3d" % v for v in col))
    print("   " + " ".join("%3d" % y for y in range(1120, 1360, 8)))
