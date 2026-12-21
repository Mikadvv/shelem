# -*- coding: utf-8 -*-
"""Locate coloured (non-neutral) pixel bands in a rendered screen PNG, so the
sheet's art can be found in the shot by measurement instead of by eye."""
import sys
from PIL import Image

SHOT = sys.argv[1] if len(sys.argv) > 1 else r'D:\shelem\docs\screens\s9-3.png'
shot = Image.open(SHOT).convert('RGB')
sp = shot.load()
W, H = shot.size
print('shot', W, H)


def colour_row(y, x0=0, x1=None):
    x1 = x1 or W
    n = 0
    for x in range(x0, x1, 2):
        r, g, b = sp[x, y]
        if max(r, g, b) - min(r, g, b) > 45:
            n += 1
    return n


def bands(x0, x1, thr=6, gap=8):
    res = []
    cur = None
    for y in range(H):
        n = colour_row(y, x0, x1)
        if n > thr and cur is None:
            cur = y
        elif n <= thr and cur is not None:
            if res and cur - res[-1][1] <= gap:
                res[-1][1] = y - 1
            else:
                res.append([cur, y - 1])
            cur = None
    if cur is not None:
        res.append([cur, H - 1])
    return res


for tag, x0, x1 in (('full', 0, W), ('right half', (W * 11) // 20, W), ('left half', 0, W // 2)):
    print('-- %s' % tag)
    for b in bands(x0, x1):
        print('   y %4d..%4d  h %4d  centre %4d' % (b[0], b[1], b[1] - b[0] + 1, (b[0] + b[1]) // 2))
