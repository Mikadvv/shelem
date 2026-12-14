# -*- coding: utf-8 -*-
"""Row-internal geometry of sheet 9's four panels: coarse run-length scans on
selected rows/columns, printed compactly (dark trays, capsule, button, notch).

Usage: python tools/rows-s.py <boxY0> <boxY1>
"""
import sys
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()
W, H = im.size


def runs_row(y, x0, x1, test):
    out = []
    cur = None
    for x in range(x0, x1 + 1):
        o = test(px[x, y])
        if o and cur is None:
            cur = x
        elif not o and cur is not None:
            out.append((cur, x - 1))
            cur = None
    if cur is not None:
        out.append((cur, x1))
    return out


def runs_col(x, y0, y1, test):
    out = []
    cur = None
    for y in range(y0, y1 + 1):
        o = test(px[x, y])
        if o and cur is None:
            cur = y
        elif not o and cur is not None:
            out.append((cur, y - 1))
            cur = None
    if cur is not None:
        out.append((cur, y1))
    return out


def lum(p):
    return (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000


opaque = lambda p: p[3] > 8
dark = lambda p: p[3] > 60 and lum(p) < 95

try:
    Y0 = int(sys.argv[1]); Y1 = int(sys.argv[2])
except Exception:
    Y0, Y1 = 393, 593
print('panel y %d..%d  centre row %d' % (Y0, Y1, (Y0 + Y1) // 2))
print('dark runs, row y=%d : %s' % ((Y0 + Y1) // 2, runs_row((Y0 + Y1) // 2, 60, 700, dark)))
for frac in (0.30, 0.50, 0.70):
    y = int(Y0 + (Y1 - Y0) * frac)
    print('dark runs, row y=%d : %s' % (y, runs_row(y, 60, 700, dark)))
for y in (Y0 + 6, Y0 + 14, Y0 + 26):
    print('opaque runs, row y=%d : %s' % (y, runs_row(y, 55, 700, opaque)))
c = (Y0 + Y1) // 2
for x in (80, 200, 380, 420, 470, 500, 560, 640, 670):
    print('dark runs, col x=%d : %s' % (x, runs_col(x, Y0 - 8, Y1 + 8, dark)))
