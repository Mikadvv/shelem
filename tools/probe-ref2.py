# -*- coding: utf-8 -*-
"""Locate the bid sheet's regions precisely by colour masks."""
import os
from PIL import Image
import numpy as np

D = "D:\\shelem\\docs\\screens\\reference"
for name in ("03-auction-150.png", "04-auction-110.png"):
    a = np.asarray(Image.open(os.path.join(D, name)).convert("RGB")).astype(np.int16)
    H, W, _ = a.shape
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    print("=== %s  %dx%d" % (name, W, H))
    masks = {
        "gold(bright)": (R > 170) & (G > 130) & (B < 140) & (R - B > 60),
        "green(bright)": (G > 150) & (R < 150) & (G - R > 40),
        "white": (R > 200) & (G > 200) & (B > 200),
    }
    for k, m in masks.items():
        rows = np.where(m.sum(axis=1) > 12)[0]
        cols = np.where(m.sum(axis=0) > 12)[0]
        print("  %-14s y %s..%s  x %s..%s  px=%d" % (
            k, rows.min() if len(rows) else "-", rows.max() if len(rows) else "-",
            cols.min() if len(cols) else "-", cols.max() if len(cols) else "-", m.sum()))
    # row-wise gold density profile to find distinct bands
    g = masks["gold(bright)"]
    counts = g.sum(axis=1)
    print("  gold row bands (contiguous y where count>25):")
    inb = False
    for y in range(H):
        if counts[y] > 25 and not inb:
            s = y; inb = True
        elif counts[y] <= 25 and inb:
            if y - s > 4:
                sub = g[s:y]
                cols = np.where(sub.sum(axis=0) > 0)[0]
                print("    y %4d..%4d (h %3d)  x %4d..%4d  peak=%d" % (s, y - 1, y - s, cols.min(), cols.max(), counts[s:y].max()))
            inb = False
    print()
