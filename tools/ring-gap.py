# -*- coding: utf-8 -*-
import os
import numpy as np
from PIL import Image

SRC = r"D:\shelem\backend\cmd\play\web\assets\ui-p\pf-card-ring.png"
A = np.array(Image.open(SRC).convert("RGBA"), np.float32) / 255.0
H, W = A.shape[:2]
print("ring %dx%d" % (W, H))


def runs(mask, gap=0):
    idx = np.where(mask)[0]
    if len(idx) == 0:
        return []
    out, s, p = [], idx[0], idx[0]
    for i in idx[1:]:
        if i - p > gap + 1:
            out.append((int(s), int(p))); s = i
        p = i
    out.append((int(s), int(p)))
    return out


print("\n-- alpha runs along vertical cuts --")
for c in (0, 5, 20, 60, 200, 400, 700, 794):
    r = runs(A[:, c, 3] > 0.02)
    print("col %3d:" % c, r[:6], "..." if len(r) > 6 else "")

print("\n-- alpha runs along horizontal cuts --")
for r_ in (0, 3, 8, 16, 40, 200, 400):
    r = runs(A[r_, :, 3] > 0.02)
    print("row %3d:" % r_, r[:6], "..." if len(r) > 6 else "")

print("\n-- top-centre column 400, rows 0..26 (a=alpha, rgb) --")
for i in range(0, 27):
    p = A[i, 400]
    print("  %2d a=%.3f  rgb=(%.3f %.3f %.3f)" % (i, p[3], p[0], p[1], p[2]))

print("\n-- left-centre row 200, cols 0..26 --")
for i in range(0, 27):
    p = A[200, i]
    print("  %2d a=%.3f  rgb=(%.3f %.3f %.3f)" % (i, p[3], p[0], p[1], p[2]))
