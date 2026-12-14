# -*- coding: utf-8 -*-
"""Precise per-piece boxes: scan rows/cols and report runs of opaque pixels."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
ima = Image.open(SHEET).convert('RGBA')
W, H = ima.size
px = ima.load()


def runs_row(y, x0, x1, thr=8):
    out = []
    cur = None
    for x in range(x0, x1 + 1):
        o = px[x, y][3] > thr
        if o and cur is None:
            cur = x
        elif not o and cur is not None:
            out.append((cur, x - 1))
            cur = None
    if cur is not None:
        out.append((cur, x1))
    return out


def runs_col(x, y0, y1, thr=8):
    out = []
    cur = None
    for y in range(y0, y1 + 1):
        o = px[x, y][3] > thr
        if o and cur is None:
            cur = y
        elif not o and cur is not None:
            out.append((cur, y - 1))
            cur = None
    if cur is not None:
        out.append((cur, y1))
    return out


def bbox(x0, y0, x1, y1, thr=8):
    a = ima.crop((x0, y0, x1 + 1, y1 + 1)).getchannel('A')
    b = a.getbbox()
    if not b:
        return None
    return (x0 + b[0], y0 + b[1], x0 + b[2] - 1, y0 + b[3] - 1)


PIECES = [
    ('back',    (30, 40, 95, 110)),
    ('barcoin', (460, 18, 740, 80)),
    ('barteth', (460, 82, 740, 142)),
    ('toggle',  (80, 180, 675, 275)),
    ('pillkey', (70, 290, 375, 365)),
    ('pilllock',(380, 290, 690, 365)),
    ('row1',    (60, 385, 695, 600)),
    ('row2',    (60, 610, 695, 825)),
    ('row3',    (60, 840, 695, 1055)),
    ('row4',    (60, 1068, 695, 1285)),
]
for name, (x0, y0, x1, y1) in PIECES:
    print('%-9s bbox %s' % (name, bbox(x0, y0, x1, y1)))

print()
print('-- row scans')
for y in (48, 60, 110, 130, 220, 260, 320, 350):
    print('  y%4d %s' % (y, runs_row(y, 30, 740)))
print('-- col scans')
for x in (60, 200, 361, 520, 700):
    print('  x%4d %s' % (x, runs_col(x, 10, 300)))
