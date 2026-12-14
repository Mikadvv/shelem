# -*- coding: utf-8 -*-
"""Cut the table-select screen (sheet 9) UI kit out of the supplied design sheet.

Every element is cut at its exact sheet coordinates (verified against the sheet's
own alpha with tools/probe-s3.py) so the CSS layer can place it with
`left/top/width` fractions of the 756x1344 canvas.  The four rows are all cut to
the same 609x202 band on a 228 px pitch; row 2's hanging ribbon is deliberately
left out so the fourth panel is not a different size from the other three.

Run:  set PYTHONIOENCODING=utf-8 && python tools/cut-kit-s.py [outdir]
"""
import os
import sys
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
OUT = sys.argv[1] if len(sys.argv) > 1 else r'D:\shelem\backend\cmd\play\web\assets\ui-s'

# name, box (x0, y0, x1, y1) in sheet pixels
KIT = [
    ('s-back.png',      (41, 54, 72, 110)),
    ('s-bar-coin.png',  (477, 25, 732, 73)),
    ('s-bar-teth.png',  (477, 87, 732, 136)),
    ('s-tog.png',       (94, 191, 665, 268)),
    ('s-pill-key.png',  (74, 292, 369, 362)),
    ('s-pill-lock.png', (386, 292, 681, 362)),
    ('s-row1.png',      (73, 391, 682, 593)),
    ('s-row2.png',      (73, 618, 682, 820)),
    ('s-row3.png',      (75, 846, 680, 1048)),
    ('s-row4.png',      (73, 1074, 682, 1276)),
]

img = Image.open(SHEET).convert('RGBA')
if img.size != (756, 1344):
    print('WARNING: sheet is %dx%d, expected 756x1344' % img.size)
if not os.path.isdir(OUT):
    os.makedirs(OUT)
lines = []
for name, (x0, y0, x1, y1) in KIT:
    piece = img.crop((x0, y0, x1, y1))
    piece.save(os.path.join(OUT, name))
    bb = piece.getchannel('A').getbbox()
    lines.append('%-16s x %3d..%3d y %4d..%4d  %3dx%3d  alpha%s  l %.4f t %.4f w %.4f h %.4f'
                 % (name, x0, x1, y0, y1, x1 - x0, y1 - y0, bb,
                    x0 / 756.0, y0 / 1344.0, (x1 - x0) / 756.0, (y1 - y0) / 1344.0))
print('sheet %s -> %s' % (os.path.basename(SHEET), OUT))
print('\n'.join(lines))
with open(os.path.join(OUT, 'kit-s.txt'), 'w') as f:
    f.write('sheet 9 kit -- table-select screen, 756x1344 canvas\n')
    f.write('\n'.join(lines) + '\n')
