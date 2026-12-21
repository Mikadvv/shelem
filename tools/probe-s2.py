# -*- coding: utf-8 -*-
"""Row profile inside each vertical band + column profile per band, so the
art's internal structure (trays, capsule, notch, studs) can be located."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
ima = Image.open(SHEET).convert('RGBA')
W, H = ima.size
px = ima.load()
A = [[px[x, y][3] for x in range(W)] for y in range(H)]


def profile(y0, y1, x0, x1, tag):
    print('== %s  y %d..%d x %d..%d' % (tag, y0, y1, x0, x1))
    print('  -- rows (y, count, x-first, x-last):')
    for y in range(y0, y1 + 1):
        xs = [x for x in range(x0, x1 + 1) if A[y][x] > 8]
        if xs:
            print('   y%4d n%4d  %3d..%3d' % (y, len(xs), xs[0], xs[-1]))
    print('  -- cols (x, count):')
    out = []
    for x in range(x0, x1 + 1):
        n = sum(1 for y in range(y0, y1 + 1) if A[y][x] > 8)
        out.append((x, n))
    # compress: print runs of equal count
    run = None
    for x, n in out:
        if run is None:
            run = [x, x, n]
        elif run[2] == n:
            run[1] = x
        else:
            print('   x%3d..%3d n%3d' % (run[0], run[1], run[2]))
            run = [x, x, n]
    if run:
        print('   x%3d..%3d n%3d' % (run[0], run[1], run[2]))


profile(20, 145, 460, 740, 'top bars')
profile(180, 275, 80, 675, 'toggle')
profile(290, 365, 70, 690, 'two pills')
