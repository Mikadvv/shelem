# -*- coding: utf-8 -*-
"""Cut the league banner out of the reference mock-up of the lobby.

The banner in the owner's reference (`Gemini_Generated_Image_gm1n3wgm1n3wgm1n (2).jpeg`)
is a whole designed slate: the gold double frame, the tether token with the ornate
cards behind it on the left, the trophy with the card fan on the right, and the
example wording painted into it.  We want the slate and not the wording - the name
and the prize on our banner are the league's own, out of `/api/rooms` - so the band
the words sit in is rebuilt by interpolating DOWN each column between the two clean
rows above and below it.  Vertical, so the shade the slate already carries across
its width survives; only the example's lettering goes.

Box: sheet x 100..655, y 191..319 (the panel plus the 3px its own shadow bleeds).
Text band: sheet x 278..494, y 205..306.

Usage: python tools/cut-banner.py
"""
import os
from PIL import Image
import numpy as np

REF = r'D:\shelem\استایل جدید\Gemini_Generated_Image_gm1n3wgm1n3wgm1n (2).jpeg'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-h\h-banner.png'

BOX = (100, 191, 655, 319)
X0, X1 = 278, 494          # the band the example's wording occupies, sheet px
Y0, Y1 = 205, 306

im = Image.open(REF).convert('RGB')
crop = np.asarray(im.crop(BOX)).astype(np.float64).copy()
h, w, _ = crop.shape

x0, x1 = X0 - BOX[0], X1 - BOX[0]
y0, y1 = Y0 - BOX[1], Y1 - BOX[1]

# Three clean rows on either side of the band, averaged, so the join is not a line.
top = crop[y0 - 3:y0].mean(axis=0)
bot = crop[y1 + 1:y1 + 4].mean(axis=0)
for y in range(y0, y1 + 1):
    t = (y - (y0 - 1)) / float((y1 + 1) - (y0 - 1))
    crop[y, x0:x1 + 1] = top[x0:x1 + 1] * (1 - t) + bot[x0:x1 + 1] * t

out = Image.fromarray(crop.round().astype(np.uint8))
out.save(OUT)
print('wrote %s  %dx%d  %d bytes' % (OUT, w, h, os.path.getsize(OUT)))
print('place it at left 100/756, top 191/1344, width 555/756, height 128/1344')
