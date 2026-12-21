# -*- coding: utf-8 -*-
"""The mock with a labelled 100-px grid, so a crop coordinate can be trusted.

    python tools/pf-grid.py out.jpg [scale]
"""
import sys
from PIL import Image, ImageDraw

MOCK = r"D:\shelem\استایل جدید\Gemini_Generated_Image_i7sr0qi7sr0qi7sr (1).jpeg"
out = sys.argv[1]
scale = float(sys.argv[2]) if len(sys.argv) > 2 else 0.55

im = Image.open(MOCK).convert("RGB")
im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
d = ImageDraw.Draw(im)
step = 100 * scale
y = 0.0
n = 0
while y < im.height:
    d.line([(0, y), (im.width, y)], fill=(255, 60, 60), width=1)
    d.text((3, y + 2), str(n * 100), fill=(255, 240, 120))
    y += step
    n += 1
x = 0.0
n = 0
while x < im.width:
    d.line([(x, 0), (x, im.height)], fill=(80, 200, 255), width=1)
    d.text((x + 2, 2), str(n * 100), fill=(180, 240, 255))
    x += step
    n += 1
im.save(out, quality=85, optimize=True)
print(out, im.size)
