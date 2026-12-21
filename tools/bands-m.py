# -*- coding: utf-8 -*-
"""Find exact element boxes on sheet 10 by locating fully transparent separator
bands, so a cut never grabs its neighbour."""
import numpy as np
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (10).png'
A = np.array(Image.open(SHEET).convert('RGBA'))[:, :, 3]
H, W = A.shape
THR = 10


def bands(mask_1d, minlen=1):
    """runs of True (blank) in a 1-d boolean array -> [(start, end_exclusive)]"""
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


def report(label, x0, y0, x1, y1):
    sub = A[y0:y1, x0:x1]
    rowblank = (sub.max(axis=1) <= THR)
    print('==', label, 'region x %d..%d y %d..%d' % (x0, x1, y0, y1))
    print('   blank row bands:', [(y0 + a, y0 + b) for a, b in bands(rowblank)])
    # content rows
    content = bands(~rowblank)
    for a, b in content:
        strip = sub[a:b]
        colblank = strip.max(axis=0) <= THR
        cb = bands(~colblank)
        if cb:
            cx0 = x0 + cb[0][0]
            cx1 = x0 + cb[-1][1]
        else:
            cx0 = cx1 = -1
        print('   band y %4d..%4d  content x %d..%d  (h %d)' % (y0 + a, y0 + b, cx0, cx1, b - a))


report('bars', 150, 950, 620, 1344)
report('top', 0, 0, 756, 200)
report('ring', 0, 180, 756, 960)