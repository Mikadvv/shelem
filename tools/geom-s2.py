# -*- coding: utf-8 -*-
"""Internal geometry of sheet 9's top bars, back chevron and toggle text areas."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()


def lum(p):
    return (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000


def show(tag, y0, y1, x0, x1, test, label):
    runs = []
    cur = None
    for x in range(x0, x1 + 1):
        v = sum(1 for y in range(y0, y1 + 1) if test(px[x, y]))
        if v and cur is None:
            cur = x
        elif not v and cur is not None:
            runs.append((cur, x - 1))
            cur = None
    if cur is not None:
        runs.append((cur, x1))
    print('%-10s %s x-runs: %s' % (tag, label, runs))


opaque = lambda p: p[3] > 120
bright = lambda p: p[3] > 120 and lum(p) > 210
goldish = lambda p: p[3] > 120 and p[0] > 150 and p[1] > 110 and p[2] < 130

show('coinbar', 24, 73, 470, 740, opaque, 'opaque')
show('coinbar', 24, 73, 470, 740, bright, 'bright')
show('tethbar', 87, 136, 470, 740, opaque, 'opaque')
show('tethbar', 87, 136, 470, 740, bright, 'bright')
show('back', 55, 108, 30, 100, bright, 'bright')
show('toggle', 184, 268, 88, 675, bright, 'bright')
show('pill1', 295, 357, 74, 369, bright, 'bright')
show('pill2', 295, 357, 386, 682, bright, 'bright')

# vertical extents of the bars' bright plus square
for tag, x0, x1, y0, y1 in (('coinbar', 660, 740, 10, 80), ('tethbar', 660, 740, 80, 145)):
    ys = [y for y in range(y0, y1) if sum(1 for x in range(x0, x1) if bright(px[x, y])) > 3]
    print('%-10s bright rows: %s..%s' % (tag, min(ys) if ys else None, max(ys) if ys else None))
