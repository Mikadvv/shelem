# -*- coding: utf-8 -*-
"""Tile crops of the profile mock so a corner can be read at full detail.

    python tools/pf-mock-crop.py out.png x0,y0,x1,y1 [x0,y0,x1,y1 ...]
"""
import sys
from PIL import Image

MOCK = r"D:\shelem\استایل جدید\Gemini_Generated_Image_i7sr0qi7sr0qi7sr (1).jpeg"
out = sys.argv[1]
vert = "-v" in sys.argv
zoom = 1.0
boxes = []
for a in sys.argv[2:]:
    if a == "-v":
        continue
    if a.startswith("-z"):
        zoom = float(a[2:])
        continue
    boxes.append([int(v) for v in a.split(",")])

vert = "-v" in sys.argv
boxes = [b for b in boxes]
scale = 1.0
im = Image.open(MOCK).convert("RGB")
crops = [im.crop(tuple(b)) for b in boxes]
if zoom != 1.0:
    crops = [c.resize((round(c.width * zoom), round(c.height * zoom)), Image.LANCZOS)
             for c in crops]
if vert:
    W = max(c.width for c in crops)
    H = sum(c.height for c in crops) + 8 * (len(crops) - 1)
    sheet = Image.new("RGB", (W, H), (0, 0, 0))
    y = 0
    for c in crops:
        sheet.paste(c, (0, y))
        y += c.height + 8
else:
    W = sum(c.width for c in crops) + 8 * (len(crops) - 1)
    H = max(c.height for c in crops)
    sheet = Image.new("RGB", (W, H), (0, 0, 0))
    x = 0
    for c in crops:
        sheet.paste(c, (x, 0))
        x += c.width + 8
sheet.save(out, optimize=True)
print(out, sheet.size, "of", im.size)
