# -*- coding: utf-8 -*-
"""Column-crossing runs for a y band: how many rows in the band are dark at x."""
import sys
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()


def lum(p):
    return (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000


def colcount(y0, y1, x0, x1, thr=95):
    out = []
    for x in range(x0, x1 + 1):
        n = sum(1 for y in range(y0, y1 + 1) if px[x, y][3] > 60 and lum(px[x, y]) < thr)
        out.append((x, n))
    return out


def compress(pairs, step=2):
    s = ''
    for x, n in pairs:
        c = ' ' if n == 0 else ('#' if n > 60 else ('+' if n > 30 else ('.' if n > 10 else ':')))
        s += c
    return s


x0, x1 = 80, 690
bands = [('notch band', 398, 440), ('trays band', 443, 520), ('button band', 522, 580)]
for tag, y0, y1 in bands:
    print('-- %s y %d..%d' % (tag, y0, y1))
    for x, n in colcount(y0, y1, x0, x1):
        if n:
            pass
    pairs = colcount(y0, y1, x0, x1)
    for start in range(x0, x1 + 1, 60):
        chunk = [p for p in pairs if start <= p[0] < start + 60]
        print('  x%3d %s' % (start, compress(chunk)))
print('legend: # full column dark, + most, . some, : few; 6px per char')
