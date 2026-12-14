# -*- coding: utf-8 -*-
"""Column/row histograms of light pixels in the raw shot: gives the app's exact
rect inside the shot so k (shot px per CSS px) can be derived."""
from PIL import Image
import sys

p = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\docs\screens\t-p8.png"
im = Image.open(p).convert("RGB")
W, H = im.size
px = im.load()
light = lambda r, g, b: (r + g + b) / 3.0 > 70
colcount = []
for x in range(W):
    c = 0
    for y in range(0, H, 2):
        if light(*px[x, y]):
            c += 1
    colcount.append(c)
rowcount = []
for y in range(H):
    c = 0
    for x in range(0, W, 2):
        if light(*px[x, y]):
            c += 1
    rowcount.append(c)

thr_c = max(colcount) * 0.25
thr_r = max(rowcount) * 0.25
xs = [x for x, c in enumerate(colcount) if c > thr_c]
ys = [y for y, c in enumerate(rowcount) if c > thr_r]
print("shot %dx%d" % (W, H))
print("light columns  %d..%d (width %d)  max_count=%d thr=%d" % (xs[0], xs[-1], xs[-1] - xs[0] + 1, max(colcount), thr_c))
print("light rows     %d..%d (height %d) max_count=%d thr=%d" % (ys[0], ys[-1], ys[-1] - ys[0] + 1, max(rowcount), thr_r))
print("=> k_x = %.4f  k_y = %.4f" % ((xs[-1] - xs[0] + 1) / 432.0, (ys[-1] - ys[0] + 1) / 768.0))
print("JS rect in CSS: x=117.33 y=59.23 w=432 h=768")
print("=> implied shot origin x = %.1f (measure %.1f)  y = %.1f (measure %.1f)"
      % (117.33 * (xs[-1] - xs[0] + 1) / 432.0, xs[0], 59.23 * (ys[-1] - ys[0] + 1) / 768.0, ys[0]))
