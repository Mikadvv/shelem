# -*- coding: utf-8 -*-
"""Measure sheet 9: alpha bbox overall, row band projection, and per-element
alpha bbox probes, so the cut boxes can be checked against the real pixels."""
import sys
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
ima = Image.open(SHEET).convert('RGBA')
W, H = ima.size
a = ima.getchannel('A')
print('size', W, H, 'alpha bbox', a.getbbox())

px = ima.load()
# per-row count of pixels with a>8, printed as bands where the count is > 0
rows = []
for y in range(H):
    n = 0
    for x in range(W):
        if px[x, y][3] > 8:
            n += 1
    rows.append(n)
bands = []
cur = None
for y, n in enumerate(rows):
    if n > 0 and cur is None:
        cur = y
    elif n == 0 and cur is not None:
        bands.append((cur, y - 1, max(rows[cur:y])))
        cur = None
if cur is not None:
    bands.append((cur, H - 1, max(rows[cur:])))
print('vertical bands (y0,y1,maxwidth):')
for b in bands:
    print('   ', b)

# columns for the whole sheet
cols = [0] * W
for y in range(H):
    for x in range(W):
        if px[x, y][3] > 8:
            cols[x] += 1
cbands = []
cur = None
for x, n in enumerate(cols):
    if n > 0 and cur is None:
        cur = x
    elif n == 0 and cur is not None:
        cbands.append((cur, x - 1, max(cols[cur:x])))
        cur = None
if cur is not None:
    cbands.append((cur, W - 1, max(cols[cur:])))
print('horizontal bands (x0,x1,maxheight):')
for b in cbands:
    print('   ', b)
