# -*- coding: utf-8 -*-
"""Exact ring / plate / panel colours around his cartouche in the reference."""
import numpy as np
from PIL import Image

a = np.asarray(Image.open("D:\\shelem\\docs\\screens\\reference\\03-auction-150.png").convert("RGB")).astype(np.int32)
print("ref", a.shape)


def row(y, x0, x1, step=4):
    print("row y=%d" % y)
    line = []
    for x in range(x0, x1, step):
        r, g, b = a[y, x]
        line.append("%d:%d,%d,%d" % (x, r, g, b))
    for i in range(0, len(line), 6):
        print("   " + "  ".join(line[i:i + 6]))


def col(x, y0, y1, step=4):
    print("col x=%d" % x)
    line = []
    for y in range(y0, y1, step):
        r, g, b = a[y, x]
        line.append("%d:%d,%d,%d" % (y, r, g, b))
    for i in range(0, len(line), 6):
        print("   " + "  ".join(line[i:i + 6]))


row(1250, 370, 750)
col(560, 1120, 1370)