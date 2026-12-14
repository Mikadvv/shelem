# -*- coding: utf-8 -*-
"""Probe the grey-line digit region of the ORIGINAL reference."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)

# local (body) coords of interest
x0, x1, y0, y1 = 290, 470, 120, 190
blk = src[BY0 + y0:BY0 + y1, BX0 + x0:BX0 + x1]
lum = blk.mean(axis=2)
print("blk", blk.shape, "lum stats min %.0f max %.0f" % (lum.min(), lum.max()))
hist, edges = np.histogram(lum, bins=[0, 60, 80, 100, 120, 140, 160, 180, 200, 255])
for i in range(len(hist)):
    print("  %3d-%3d : %5d" % (edges[i], edges[i + 1], hist[i]))
# per-row max in the columns where digits should be (local x 340..430)
sub = lum[:, 50:140]
for r in range(0, sub.shape[0], 2):
    print("  y%3d max %5.0f  mean %5.1f" % (y0 + r, sub[r].max(), sub[r].mean()))
Image.fromarray(blk.astype(np.uint8)).resize((blk.shape[1] * 4, blk.shape[0] * 4), Image.NEAREST) \
    .save(OUT + "zoom-digits2.png")
print("wrote zoom-digits2.png")
