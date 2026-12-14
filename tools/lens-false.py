# -*- coding: utf-8 -*-
"""Colour-code the quick-lens region by luminance and label axes, so the glyph
and the rim can be read off with certainty."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
X0, X1, Y0, Y1 = 100, 340, 1150, 1340
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
lum = a.mean(axis=2)
S = 4
sub = lum[Y0:Y1 + 1, X0:X1 + 1]
H, W = sub.shape
# colour classes: gold ink (>140) red, mid 60..140 yellow, dark 40..60 grey, rest black
img = np.zeros((H, W, 3), np.uint8)
img[lum[Y0:Y1 + 1, X0:X1 + 1] > 140] = [255, 40, 40]
mid = (sub > 60) & (sub <= 140)
img[mid] = [230, 200, 60]
dk = (sub > 40) & (sub <= 60)
img[dk] = [110, 110, 110]
big = np.repeat(np.repeat(img, S, 0), S, 1)
for x in range(X0, X1 + 1, 10):
    c = [0, 255, 0] if x % 50 == 0 else [0, 90, 0]
    big[:, (x - X0) * S] = c
for y in range(Y0, Y1 + 1, 10):
    c = [0, 255, 255] if y % 50 == 0 else [0, 80, 80]
    big[(y - Y0) * S, :] = c
Image.fromarray(big).save(OUT + "lens-false.png")
print("wrote lens-false.png %dx%d  crop x %d..%d y %d..%d; bright green/cyan lines every 50"
      % (big.shape[1], big.shape[0], X0, X1, Y0, Y1))
# numeric bounds of the gold ink inside this crop, per connected row band
ink = sub > 140
ys, xs = np.where(ink)
print("all gold ink in crop: x %d..%d y %d..%d  (%d px)" %
      (xs.min() + X0, xs.max() + X0, ys.min() + Y0, ys.max() + Y0, len(xs)))
cols = ink.sum(0)
runs, x = [], 0
while x < len(cols):
    if cols[x] == 0:
        x += 1
        continue
    s = x
    while x < len(cols) and cols[x] > 0:
        x += 1
    runs.append((s + X0, x - 1 + X0))
print("gold column runs (ref x):", runs)
rows = ink.sum(1)
runs, y = [], 0
while y < len(rows):
    if rows[y] == 0:
        y += 1
        continue
    s = y
    while y < len(rows) and rows[y] > 0:
        y += 1
    runs.append((s + Y0, y - 1 + Y0))
print("gold row runs (ref y):", runs)