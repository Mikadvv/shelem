# -*- coding: utf-8 -*-
"""Second pass: column splits on the top strip and a finer row split on the
middle bars, so each cut is exactly one element."""
import numpy as np
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (10).png'
A = np.array(Image.open(SHEET).convert('RGBA'))[:, :, 3]
H, W = A.shape


def bands(mask_1d, minlen=1):
    out, s = [], None
    for i, v in enumerate(mask_1d):
        if v and s is None:
            s = i
        elif not v and s is not None:
            if i - s >= minlen:
                out.append((s, i))
            s = None
    if s is not None and len(mask_1d) - s >= minlen:
        out.append((s, len(mask_1d)))
    return out


def cols(label, x0, y0, x1, y1, thr):
    sub = A[y0:y1, x0:x1]
    cb = bands(sub.max(axis=0) <= thr, 1)
    print('==', label, 'thr', thr, 'region x %d..%d y %d..%d' % (x0, y0, x1, y1))
    print('   blank col bands:', [(x0 + a, x0 + b) for a, b in cb])
    for a, b in bands(sub.max(axis=0) > thr, 1):
        strip = sub[:, a:b]
        rb = bands(strip.max(axis=1) > thr, 1)
        if rb:
            print('   col band x %4d..%4d  content y %d..%d' % (x0 + a, x0 + b, y0 + rb[0][0], y0 + rb[-1][1]))


def rows(label, x0, y0, x1, y1, thr):
    sub = A[y0:y1, x0:x1]
    rb = bands(sub.max(axis=1) > thr, 1)
    print('==', label, 'thr', thr, 'region x %d..%d y %d..%d' % (x0, y0, x1, y1))
    for a, b in rb:
        strip = sub[a:b]
        cb = bands(strip.max(axis=0) > thr, 1)
        print('   row band y %4d..%4d  content x %d..%d' % (y0 + a, y0 + b, x0 + cb[0][0], x0 + cb[-1][1]))


cols('top', 0, 0, 756, 172, 10)
rows('mid bars', 150, 1060, 620, 1240, 40)
rows('mid bars thr90', 150, 1060, 620, 1240, 90)