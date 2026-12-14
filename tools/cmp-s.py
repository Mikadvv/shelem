# -*- coding: utf-8 -*-
"""Physically compare a rendered screen PNG with sheet 9: measure the row panel
edges in the shot and print the same fractions, so CSS-vs-sheet is exact."""
import sys
from PIL import Image

SHOT = r'D:\shelem\docs\screens\s9-3.png'
SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'

shot = Image.open(SHOT).convert('RGB')
print('shot size', shot.size)
sp = shot.load()
W, H = shot.size

# find the four row panels: rows that contain many gold-ish pixels
def goldish(p):
    r, g, b = p
    return r > 150 and g > 105 and b < 150 and r - b > 45


gold_rows = [y for y in range(H) if sum(1 for x in range(0, W, 3) if goldish(sp[x, y])) > 40]
bands = []
cur = None
for y in gold_rows:
    if cur is None:
        cur = [y, y]
    elif y - cur[1] <= 3:
        cur[1] = y
    else:
        bands.append(tuple(cur))
        cur = [y, y]
if cur:
    bands.append(tuple(cur))
print('gold-horizontal bands (device px):', bands)

sheet = Image.open(SHEET).convert('RGBA')
print('sheet size', sheet.size)
sp2 = sheet.load()
sgold = [y for y in range(sheet.size[1]) if sum(1 for x in range(0, 756, 3) if goldish(sp2[x, y][:3])) > 40]
bands2 = []
cur = None
for y in sgold:
    if cur is None:
        cur = [y, y]
    elif y - cur[1] <= 3:
        cur[1] = y
    else:
        bands2.append(tuple(cur))
        cur = [y, y]
if cur:
    bands2.append(tuple(cur))
print('sheet gold-horizontal bands:', bands2)
