# -*- coding: utf-8 -*-
"""Quick lens crop with a labelled reference-coordinate grid, 3x, so every
feature can be read off directly."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
X0, X1, Y0, Y1 = 100, 330, 1150, 1330
c = a[Y0:Y1 + 1, X0:X1 + 1].astype(np.uint8).copy()
S = 3
big = np.repeat(np.repeat(c, S, 0), S, 1)
for x in range(X0, X1 + 1):
    if x % 20 == 0:
        big[:, (x - X0) * S] = [255, 0, 0]      # vertical line = an x value
for y in range(Y0, Y1 + 1):
    if y % 20 == 0:
        big[(y - Y0) * S, :] = [0, 255, 0]      # horizontal line = a y value
Image.fromarray(big).save(OUT + "quick-grid.png")
print("wrote quick-grid.png (%dx%d)  crop ref x %d..%d y %d..%d, red every 20 x, green every 20 y"
      % (big.shape[1], big.shape[0], X0, X1, Y0, Y1))
