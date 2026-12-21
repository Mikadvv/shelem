# -*- coding: utf-8 -*-
"""Close look at the quick plate (۱۰۰ circle) in the reference."""
import numpy as np
from PIL import Image
REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.uint8)
x0, x1, y0, y1 = 108, 276, 1156, 1326
c = src[y0:y1, x0:x1]
Image.fromarray(c).resize((c.shape[1] * 5, c.shape[0] * 5), Image.LANCZOS).save(OUT + "quick-ref5.png")
print("wrote quick-ref5.png", c.shape)
# ink bounds of the gold digits inside the plate interior
blk = src[y0:y1, x0:x1].astype(np.float32)
g = (blk[..., 0] > 170) & (blk[..., 1] > 120) & (blk[..., 2] < 140)
sub = np.zeros_like(g)
sub[24:146, 22:146] = g[24:146, 22:146]        # plate interior only
ys = np.where(sub.sum(axis=1) > 0)[0]
xs = np.where(sub.sum(axis=0) > 0)[0]
print("gold ink in interior: local x %d..%d y %d..%d  -> ref x %d..%d y %d..%d" %
      (xs.min(), xs.max(), ys.min(), ys.max(), x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max()))
