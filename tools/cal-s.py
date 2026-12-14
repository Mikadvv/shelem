# -*- coding: utf-8 -*-
"""Calibrate a rendered screen PNG against sheet 9: find each art piece's
vertical position in the shot and divide by the sheet's own y to get the scale."""
from PIL import Image

SHOT = r'D:\shelem\docs\screens\s9-3.png'
SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
shot = Image.open(SHOT).convert('RGB')
sp = shot.load()
W, H = shot.size
print('shot', W, H, 'ratio', round(W / 430.0, 4), 'px per CSS px')


def busy_rows(x0, x1):
    out = []
    for y in range(H):
        n = 0
        for x in range(x0, x1, 2):
            r, g, b = sp[x, y]
            if r + g + b > 260:
                n += 1
        out.append(n)
    return out


def bands(vals, thr, gap=6):
    res = []
    cur = None
    for y, n in enumerate(vals):
        if n > thr and cur is None:
            cur = y
        elif n <= thr and cur is not None:
            cur2 = [cur, y - 1]
            if res and cur2[0] - res[-1][1] <= gap:
                res[-1][1] = cur2[1]
            else:
                res.append(cur2)
            cur = None
    if cur is not None:
        res.append([cur, H - 1])
    return res


# the money bars sit at the right of the stage: bright gold / teal
print('right-side bands (x 1500..1700):')
for b in bands(busy_rows(1500, 1700), 30):
    print('   y %d..%d  centre %.0f' % (b[0], b[1], (b[0] + b[1]) / 2))
print('full-width bands:')
for b in bands(busy_rows(0, W), 60):
    print('   y %d..%d  centre %.0f  h %d' % (b[0], b[1], (b[0] + b[1]) / 2, b[1] - b[0] + 1))
