# -*- coding: utf-8 -*-
"""Is the quick lens interior a flat field, and is the cartouche plate flat too?
If so both cleared regions can be filled with a measured flat colour."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
gold = (a[..., 0] > 145) & (a[..., 1] > 105) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 50)
lum = a.mean(axis=2)

def stats(name, y0, y1, x0, x1, glyph_box):
    reg = a[y0:y1 + 1, x0:x1 + 1]
    l = lum[y0:y1 + 1, x0:x1 + 1]
    g = gold[y0:y1 + 1, x0:x1 + 1]
    yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
    gy0, gy1, gx0, gx1 = glyph_box
    inside = (yy >= gy0) & (yy <= gy1) & (xx >= gx0) & (xx <= gx1)
    inter = (~g) & (l < 110) & (~inside)
    print("%s interior px %d" % (name, int(inter.sum())))
    print("   median %s" % np.median(reg[inter], axis=0).round(1))
    print("   mean   %s" % reg[inter].mean(axis=0).round(2))
    print("   std    %s" % reg[inter].std(axis=0).round(2))
    print("   lum p1/p10/p50/p90/p99 %.1f %.1f %.1f %.1f %.1f" %
          tuple(np.percentile(l[inter], [1, 10, 50, 90, 99])))
    # darkest 20% and a corner sample for gradient check
    print("   lum left-half mean %.1f  right-half mean %.1f  top mean %.1f  bottom mean %.1f"
          % (l[inter & (xx < (x0 + x1) / 2)].mean(),
             l[inter & (xx >= (x0 + x1) / 2)].mean(),
             l[inter & (yy < (y0 + y1) / 2)].mean(),
             l[inter & (yy >= (y0 + y1) / 2)].mean()))

# quick lens: ref x 128..296 y 1156..1327; glyph bbox measured x 136..223 y 1230..1270
stats("QUICK", 1200, 1290, 145, 260, (130, 1276, 130, 229))
# cartouche: ref x 447..712 y 1176..1322; value ink x 449..648 y 1197..1282
stats("CART", 1190, 1310, 460, 700, (443, 1288, 443, 654))
