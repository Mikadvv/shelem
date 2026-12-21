# -*- coding: utf-8 -*-
"""Colour profiles across the cartouche inside bid-body.png, to cut it whole."""
import numpy as np
from PIL import Image

im = Image.open("D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\bid-body.png").convert("RGBA")
a = np.asarray(im).astype(np.int32)
h, w = a.shape[:2]
print("bid-body %dx%d" % (w, h))


def row(y, x0, x1, step=6):
    out = []
    for x in range(x0, x1, step):
        r, g, b, al = a[y, x]
        out.append("%d:%d,%d,%d/%d" % (x, r, g, b, al))
    print("row y=%d  " % y + "  ".join(out))


def col(x, y0, y1, step=6):
    out = []
    for y in range(y0, y1, step):
        r, g, b, al = a[y, x]
        out.append("%d:%d,%d,%d/%d" % (y, r, g, b, al))
    print("col x=%d  " % x + "  ".join(out))


row(290, 350, 690)
col(500, 180, 400)
col(400, 180, 400)
al = a[..., 3]
ys, xs = np.nonzero(al > 16)
print("opaque bbox", xs.min(), ys.min(), xs.max(), ys.max())