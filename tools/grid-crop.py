# -*- coding: utf-8 -*-
"""A crop of an asset at Nx with a labelled grid in the asset's own pixels."""
import sys
from PIL import Image, ImageDraw, ImageFont

src = sys.argv[1]
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
z = int(sys.argv[6]) if len(sys.argv) > 6 else 4
step = int(sys.argv[7]) if len(sys.argv) > 7 else 20

im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
w, h = im.size
im = im.resize((w * z, h * z), Image.NEAREST)
out = Image.new("RGB", (w * z + 66, h * z + 40), (16, 16, 20))
out.paste(im, (60, 34))
d = ImageDraw.Draw(out)
try:
    f = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 15)
except Exception:
    f = ImageFont.load_default()
for gx in range(0, w + 1, step):
    px = 60 + gx * z
    d.line([(px, 30), (px, 34 + h * z)], fill=(255, 90, 90), width=1)
    d.text((px - 12, 10), str(x0 + gx), font=f, fill=(255, 170, 170))
for gy in range(0, h + 1, step):
    py = 34 + gy * z
    d.line([(56, py), (60 + w * z, py)], fill=(120, 200, 255), width=1)
    d.text((4, py - 8), str(y0 + gy), font=f, fill=(150, 210, 255))
out.save(r"D:\shelem\.psd-new\grid.png")
print("wrote grid.png", out.size, "crop", (x0, y0, x1, y1), "zoom", z)
