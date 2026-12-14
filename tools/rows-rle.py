# -*- coding: utf-8 -*-
"""RLE of per-column dark counts across a y band, plus per-row dark counts,
printed as compact text lines (no unicode, no images)."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()


def lum(p):
    return (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000


def dk(x, y, thr=95):
    p = px[x, y]
    return p[3] > 60 and lum(p) < thr


def rle(vals):
    out = []
    cur = None
    for k, v in vals:
        if cur is None:
            cur = [k, k, v]
        elif cur[2] == v:
            cur[1] = k
        else:
            out.append(tuple(cur))
            cur = [k, k, v]
    if cur:
        out.append(tuple(cur))
    return out


def band(tag, y0, y1, x0, x1, thr=95):
    cols = [(x, sum(1 for y in range(y0, y1 + 1) if dk(x, y, thr))) for x in range(x0, x1 + 1)]
    print('== %s y %d..%d : col runs (x0,x1,count) ignoring count 0' % (tag, y0, y1))
    print('   ' + str([r for r in rle(cols) if r[2] > 0 or (r[1] - r[0]) < 4]).replace(' ', ''))


band('notch', 396, 440, 80, 690)
band('trays', 443, 520, 80, 690)
band('button', 522, 585, 80, 690)
band('all', 396, 585, 80, 690)

rows = [(y, sum(1 for x in range(80, 691) if dk(x, y))) for y in range(392, 596)]
print('== rows dark counts (y,count)')
print('   ' + str(rle(rows)).replace(' ', ''))
