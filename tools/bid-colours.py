# -*- coding: utf-8 -*-
"""Sample the exact colours of the sheet's live text."""
import numpy as np
from PIL import Image
REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.int32)

def sample(name, x0, x1, y0, y1, thr):
    blk = src[y0:y1, x0:x1]
    m = blk.sum(axis=2) > thr
    if m.sum() == 0:
        print(name, "no pixels")
        return
    px = blk[m]
    # brightest quartile = the ink core
    order = np.argsort(px.sum(axis=1))
    core = px[order[int(len(px) * .75):]]
    print("%-14s n=%5d  all mean %s  core mean %s  max %s" %
          (name, len(px), px.mean(axis=0).round(0), core.mean(axis=0).round(0), px.max(axis=0)))

sample("cart-value",  447, 712, 1176, 1322, 330)   # gold digits on the dark plate
sample("quick-value", 120, 265, 1200, 1290, 330)
sample("last-digits", 359, 434, 1076, 1130, 300)   # grey digits on olive
sample("last-label",  440, 700, 1076, 1130, 300)   # grey label
# plate interiors
def platemean(name, x0, x1, y0, y1):
    print("%-14s mean %s" % (name, src[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0).round(0)))
platemean("cart-plate",   460, 600, 1190, 1300)
platemean("quick-plate",  140, 250, 1200, 1300)
platemean("olive-body",   100, 300, 1060, 1100)
