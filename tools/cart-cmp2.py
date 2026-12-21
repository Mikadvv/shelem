# -*- coding: utf-8 -*-
"""The cartouche plate interior in shot 03 vs shot 04, padded, plus column
profiles of the gold ink so the value slot can be located exactly."""
import numpy as np
from PIL import Image

OUT = "D:\\shelem\\.psd-new\\"
P = 22
BOX = (447 - P, 712 + P, 1176 - P, 1322 + P)   # x0, x1, y0, y1
tiles = []
for n in ["03-auction-150.png", "04-auction-110.png"]:
    a = np.asarray(Image.open("D:\\shelem\\docs\\screens\\reference\\" + n)
                   .convert("RGB")).astype(np.float32)
    c = a[BOX[2]:BOX[3] + 1, BOX[0]:BOX[1] + 1]
    tiles.append(c)
    gold = (c[..., 0] > 145) & (c[..., 1] > 105) & (c[..., 2] < 150) & (c[..., 0] - c[..., 2] > 50)
    lum = c.mean(axis=2)
    ink = gold | (lum > 110)
    cols = ink.sum(0)
    runs = []
    x = 0
    while x < len(cols):
        if cols[x] == 0:
            x += 1
            continue
        s = x
        while x < len(cols) and cols[x] > 0:
            x += 1
        runs.append((s + BOX[0], x - 1 + BOX[0]))
    ys, xs = np.where(ink)
    print(n, "crop %dx%d" % (c.shape[1], c.shape[0]))
    print("   ink bbox ref x %d..%d y %d..%d" %
          (xs.min() + BOX[0], xs.max() + BOX[0], ys.min() + BOX[2], ys.max() + BOX[2]))
    print("   ink column runs (ref x):", runs)
gap = np.full((tiles[0].shape[0], 12, 3), 255, np.float32)
both = np.concatenate([tiles[0], gap, tiles[1]], axis=1)
Image.fromarray(np.clip(both, 0, 255).astype(np.uint8)) \
    .resize((int(both.shape[1] * 2.2), int(both.shape[0] * 2.2)), Image.LANCZOS) \
    .save(OUT + "cart-cmp2.png")
print("wrote cart-cmp2.png")
