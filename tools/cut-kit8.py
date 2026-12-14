# -*- coding: utf-8 -*-
"""Cut the lobby (sheet 8) UI kit out of the supplied design sheet.

Every element is cut at its exact sheet coordinates so the CSS layer can place
it with `left/top/width/height` fractions of the 756x1344 canvas.

Usage: python tools/cut-kit8.py [outdir]
"""
import os
import sys
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (8).png'
OUT = sys.argv[1] if len(sys.argv) > 1 else r'D:\shelem\backend\cmd\play\web\assets\ui-h'

# name, box (x0, y0, x1, y1) in sheet pixels
KIT = [
    ('h-ground.png',   (0, 0, 756, 1344)),
    ('h-medal.png',    (8, 6, 142, 158)),
    ('h-bar-coin.png', (265, 12, 575, 70)),
    ('h-bar-teth.png', (262, 76, 575, 134)),
    ('h-ic-gear.png',  (605, 16, 671, 82)),
    ('h-ic-menu.png',  (672, 18, 740, 78)),
    ('h-ic-bell.png',  (676, 82, 742, 148)),
    ('h-p1.png',       (73, 349, 679, 527)),
    ('h-p2.png',       (73, 517, 681, 697)),
    ('h-p3.png',       (79, 683, 677, 863)),
    ('h-p4.png',       (277, 875, 649, 1021)),
    ('h-wheel.png',    (121, 856, 249, 1009)),
    ('h-q1.png',       (105, 1025, 261, 1149)),
    ('h-q2.png',       (289, 1025, 461, 1149)),
    ('h-q3.png',       (499, 1025, 649, 1149)),
    ('h-nav-1.png',    (11, 1191, 143, 1329)),
    ('h-nav-2.png',    (147, 1191, 279, 1329)),
    ('h-nav-3.png',    (283, 1191, 415, 1329)),
    ('h-nav-4.png',    (419, 1191, 551, 1329)),
    ('h-nav-5.png',    (555, 1191, 687, 1329)),
]

img = Image.open(SHEET).convert('RGBA')
if not os.path.isdir(OUT):
    os.makedirs(OUT)
lines = []
for name, (x0, y0, x1, y1) in KIT:
    img.crop((x0, y0, x1, y1)).save(os.path.join(OUT, name))
    lines.append('%-16s x %3d..%3d y %4d..%4d  (%3dx%3d)  l %.4f t %.4f w %.4f h %.4f'
                 % (name, x0, x1, y0, y1, x1 - x0, y1 - y0,
                    x0 / 756.0, y0 / 1344.0, (x1 - x0) / 756.0, (y1 - y0) / 1344.0))
print('sheet %s -> %s' % (os.path.basename(SHEET), OUT))
print('\n'.join(lines))
with open(os.path.join(OUT, 'kit8.txt'), 'w') as f:
    f.write('\n'.join(lines) + '\n')
