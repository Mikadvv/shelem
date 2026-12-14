# -*- coding: utf-8 -*-
"""Find the back chevron (gold, top-left) in a screen PNG: its centre in device
pixels, so the screenshot's own scale against CSS pixels can be solved."""
import json
import sys
from PIL import Image

SHOT = sys.argv[1]
DOM = {"back": [23.3, 17.3, 17.6, 31.8]}
im = Image.open(SHOT).convert('RGB')
sp = im.load()
W, H = im.size
print('shot', W, H)
# the chevron is the only gold thing in the top-left quadrant
xs, ys = [], []
for y in range(0, min(H, 400)):
    for x in range(0, min(W, 400)):
        r, g, b = sp[x, y]
        if r > 130 and g > 95 and b < 130 and r - b > 40:
            xs.append(x)
            ys.append(y)
if xs:
    print('chevron device bbox x %d..%d y %d..%d  centre (%.0f, %.0f) size %dx%d'
          % (min(xs), max(xs), min(ys), max(ys), (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2,
             max(xs) - min(xs) + 1, max(ys) - min(ys) + 1))
    if DOM:
        bx, by, bw, bh = DOM['back']
        cx, cy = bx + bw / 2, by + bh / 2
        print('dom   chevron css centre (%.1f, %.1f) size %.1fx%.1f' % (cx, cy, bw, bh))
        print('scale x %.4f  scale y %.4f' % (((min(xs) + max(xs)) / 2) / cx, ((min(ys) + max(ys)) / 2) / cy))
else:
    print('no chevron found')
