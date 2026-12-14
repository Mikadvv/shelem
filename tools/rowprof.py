# -*- coding: utf-8 -*-
"""Row/col profile dump: percentage of "gold" px per row (and top-N cols).

Usage: python tools/rowprof.py <image> [x0 y0 x1 y1]
"""
import sys
from PIL import Image
import numpy as np

img = Image.open(sys.argv[1]).convert('RGB')
if len(sys.argv) >= 6:
    x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
    img = img.crop((x0, y0, x1, y1))
    print('CROP offset', x0, y0)
a = np.asarray(img).astype(np.int16)
lo = np.array([150, 95, 25]); hi = np.array([255, 225, 160])
m = np.all((a >= lo) & (a <= hi), axis=2)
H, W = m.shape
print('size %dx%d' % (W, H))
for y in range(H):
    c = int(m[y].sum())
    if c * 100 // W >= 8:
        xs = np.nonzero(m[y])[0]
        print('y=%4d %.4f  n=%3d  x %d..%d' % (y, y / H, c, xs.min(), xs.max()))
