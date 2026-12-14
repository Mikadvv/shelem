# -*- coding: utf-8 -*-
"""Zoom the quick plate (ref x 114..270 y 1162..1320) to see plate vs glyph."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
P = 16
c = a[1162 - P:1320 + P + 1, 114 - P:270 + P + 1]
Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)) \
    .resize((c.shape[1] * 3, c.shape[0] * 3), Image.LANCZOS) \
    .save(OUT + "quick-zoom.png")
print("crop ref x %d..%d y %d..%d  -> quick-zoom.png %dx%d" %
      (114 - P, 270 + P, 1162 - P, 1320 + P, c.shape[1] * 3, c.shape[0] * 3))
# row/column gold profile strictly inside the plate box
b = a[1162:1321, 114:271]
gold = (b[..., 0] > 145) & (b[..., 1] > 105) & (b[..., 2] < 150) & (b[..., 0] - b[..., 2] > 50)
lum = b.mean(axis=2)
print("per-row gold counts (local y: n):")
for y in range(0, b.shape[0], 6):
    print("  y%3d  gold %3d  lum %5.1f" % (y, int(gold[y].sum()), lum[y].mean()))
