# -*- coding: utf-8 -*-
"""Zoom the right end of mz-bar.png with a pixel grid, so the four button
plates can be read off exactly."""
import numpy as np
from PIL import Image, ImageDraw

P = r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-bar.png"
im = Image.open(P).convert("RGB")
W, H = im.size
SC = 5
CROP = (330, 0, W, H)
c = im.crop(CROP).resize(((CROP[2] - CROP[0]) * SC, H * SC), Image.NEAREST)
d = ImageDraw.Draw(c)
for x in range(0, CROP[2] - CROP[0], 5):
    X = x * SC
    src = CROP[0] + x
    big = src % 50 == 0
    d.line([(X, 0), (X, c.height)], fill=(255, 0, 0) if big else (120, 60, 60), width=2 if big else 1)
    if big:
        d.text((X + 3, 2), str(src), fill=(255, 255, 0))
out = r"D:\shelem\.psd-new\bar-right-zoom.png"
c.save(out)
print(out, c.size)

# numeric: per column, the number of "plate" pixels = pixels lighter than the
# dark bar background and greener than the white glyphs
a = np.asarray(im).astype(np.float32)
lum = a.mean(axis=2)
for x0 in range(330, W):
    col = lum[:, x0]
    n = int(((col > 55) & (col < 200)).sum())
    if x0 % 1 == 0 and x0 in (0,):
        pass
