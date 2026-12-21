# -*- coding: utf-8 -*-
"""Map the rail band / window boundary around the baked green LIVE pill."""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-t"

for v in ("gold", "silver"):
    a = np.asarray(Image.open(D + r"\sf-%s.png" % v).convert("RGBA")).astype(np.float64)
    H, W = a.shape[:2]
    A = a[..., 3]
    print("=== %s" % v)
    print("  vertical profile at x=60 (alpha) rows 30..130:")
    prof = []
    for y in range(30, 131):
        prof.append("%d:%d" % (y, A[y, 60]))
    print("   " + " ".join(prof))
    green = (A > 60) & (a[..., 1] - a[..., 0] > 25) & (a[..., 1] - a[..., 2] > 25)
    ys, xs = np.where(green)
    gx0, gx1, gy0, gy1 = xs.min(), xs.max(), ys.min(), ys.max()
    print("  green bbox x %d..%d y %d..%d" % (gx0, gx1, gy0, gy1))
    # real art above the ring inside the pill columns (excluding green)
    reg = np.zeros((H, W), bool)
    reg[0:46, gx0 - 14:gx1 + 15] = True
    other = reg & (A > 12) & ~green
    print("  non-green opaque px above ring in pill columns:", int(other.sum()))
    if other.sum():
        oy, ox = np.where(other)
        print("    bbox x %d..%d y %d..%d" % (ox.min(), ox.max(), oy.min(), oy.max()))
    # where does the rail band end (window top) at a clean column?
    for x in (60, 100, 350):
        rows = [y for y in range(40, 140) if A[y, x] < 10]
        print("  x=%d first transparent row: %s" % (x, rows[0] if rows else None))
    # the window's inner left/right boundary at a clean row
    for y in (90, 200, 380):
        xs2 = [x for x in range(0, 80) if A[y, x] < 10]
        print("  y=%d first transparent col from left: %s" % (y, xs2[0] if xs2 else None))
    # window interior transparency map (coarse)
    tot = ((A > 12) & (np.arange(H)[:, None] > 80) & (np.arange(H)[:, None] < 420)
           & (np.arange(W)[None, :] > 40) & (np.arange(W)[None, :] < 375))
    print("  opaque px in a strict window box (x40..375 y80..420):", int(tot.sum()))
    # name capsule star
    band = np.zeros((H, W), bool)
    band[395:475, :] = True
    warm = band & (A > 128) & (a[..., 0] > 150) & (a[..., 0] - a[..., 2] > 50) & (a[..., 1] > 110)
    tx1 = 271 if v == "gold" else 254
    box = np.zeros((H, W), bool)
    box[395:475, tx1 + 3:tx1 + 48] = True
    st = warm & box
    if st.sum():
        sy, sx = np.where(st)
        print("  star-ish warm ink x %d..%d y %d..%d (%d px)" % (sx.min(), sx.max(), sy.min(), sy.max(), int(st.sum())))
        cols = {x: int(st[:, x].sum()) for x in range(tx1 + 3, tx1 + 48) if st[:, x].sum()}
        print("   cols:", cols)
