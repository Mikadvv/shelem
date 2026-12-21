# -*- coding: utf-8 -*-
"""Measure the baked LIVE labels + the capsule star on the finished frame assets.

Prints:
  * green pill bbox (green ink)
  * window-interior opaque pixels (baked art inside the video window)
  * the name capsule band and the small star bbox (bright warm ink right of the name)
"""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
GEO = {"gold": [8, 48, 406, 446], "silver": [8, 48, 406, 446]}
TEXT = {"gold": [170, 411, 271, 463], "silver": [184, 411, 254, 462]}


def bbox(m):
    ys, xs = np.where(m)
    if len(xs) == 0:
        return None
    return (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()), int(m.sum()))


for v in ("gold", "silver"):
    im = Image.open(D + r"\sf-%s.png" % v).convert("RGBA")
    a = np.asarray(im).astype(np.float64)
    H, W = a.shape[:2]
    R, G, B, A = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    print("=== %s  canvas %dx%d" % (v, W, H))
    al = A / 255.0

    # green ink: green clearly above red and blue
    green = (al > 0.25) & (G - R > 25) & (G - B > 25)
    print("  green pill bbox:", bbox(green))

    # anything opaque inside the video window (ring inset)
    x0, y0, x1, y1 = 8, 48, 406, 446
    inner = np.zeros((H, W), bool)
    inner[y0 + 16:y1 - 16, x0 + 16:x1 - 16] = True
    op = (A > 12) & inner
    print("  opaque px inside window:", int(op.sum()))
    if op.sum():
        print("  window-opaque bbox:", bbox(op))
        # split into coarse blocks
        ys, xs = np.where(op)
        for lo, hi in ((0, 80), (80, 160), (160, 240), (240, 320), (320, 400)):
            sel = (ys >= lo) & (ys < hi)
            if sel.sum():
                print("    y %3d-%3d: %6d px  x %d..%d" % (lo, hi, int(sel.sum()), xs[sel].min(), xs[sel].max()))

    # capsule band: bright warm ink in the name slot
    tx0, ty0, tx1, ty1 = TEXT[v]
    band = np.zeros((H, W), bool)
    band[ty0 - 12:ty1 + 12, :] = True
    warm = band & (al > 0.5) & (R > 150) & (R - B > 50) & (G > 110)
    print("  capsule-band warm ink bbox:", bbox(warm))
    # columns histogram to find the star (a compact blob right of tx1)
    cols = warm.sum(axis=0)
    tail = [(x, int(cols[x])) for x in range(tx1 - 4, min(W, tx1 + 60)) if cols[x] > 0]
    print("  columns after name (%d..):" % (tx1 - 4), tail)
