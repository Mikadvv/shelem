# -*- coding: utf-8 -*-
"""Cut the matchmaking (sheet 10) UI kit out of the supplied design sheet.

Boxes were measured by scanning for fully transparent separator bands on the
sheet, so no cut clips an ornament or grabs its neighbour.  Every box is the
final one: left/top/width/height fractions are fractions of the 756x1344 canvas.
"""
import os
import numpy as np
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (10).png'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-m'

img = Image.open(SHEET).convert('RGBA')
A = np.array(img)[:, :, 3]

# name, box (x0, y0, x1, y1) exclusive
KIT = [
    ('m-badge.png',   (2, 2, 114, 120)),      # laurel cup tile, top-left
    ('m-header.png',  (225, 0, 756, 172)),    # navy banner + dots + back button
    ('m-back.png',    (656, 16, 740, 96)),    # same back button, cut for a hotspot
    ('m-ring.png',    (36, 197, 730, 955)),   # wooden ring, four seats, card fan
    ('m-invite.png',  (189, 981, 566, 1054)),  # navy bar, avatars + person-plus
    ('m-chatbar.png', (192, 1067, 564, 1133)),  # steel bar + speech bubble
    ('m-leave.png',   (181, 1137, 574, 1232)),  # red pill, gold frame, undo arrow
    ('m-send.png',    (189, 1243, 566, 1318)),  # gold pill + chat icon
]

if not os.path.isdir(OUT):
    os.makedirs(OUT)
lines = []
for name, (x0, y0, x1, y1) in KIT:
    img.crop((x0, y0, x1, y1)).save(os.path.join(OUT, name))
    sub = A[y0:y1, x0:x1]
    ys, xs = np.nonzero(sub > 10)
    pad = {'top': int(ys.min()), 'bottom': int(sub.shape[0] - 1 - ys.max()),
           'left': int(xs.min()), 'right': int(sub.shape[1] - 1 - xs.max())}
    lines.append('%-13s x %3d..%3d y %4d..%4d  (%3dx%3d)  l %.4f t %.4f w %.4f h %.4f  pad %s'
                 % (name, x0, x1, y0, y1, x1 - x0, y1 - y0,
                    x0 / 756.0, y0 / 1344.0, (x1 - x0) / 756.0, (y1 - y0) / 1344.0, pad))

print('\n'.join(lines))
with open(os.path.join(OUT, 'kit-m.txt'), 'w') as f:
    f.write('sheet %s  (756x1344)\n' % os.path.basename(SHEET))
    f.write('\n'.join(lines) + '\n')