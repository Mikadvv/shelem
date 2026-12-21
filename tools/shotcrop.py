# -*- coding: utf-8 -*-
"""Crop a 430-CSS-wide phone screenshot in CSS coords and upscale for inspection.

usage: shotcrop.py SRC OUT x y w h [zoom] [cssWidth]
"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
x, y, w, h = (float(v) for v in sys.argv[3:7])
zoom = float(sys.argv[7]) if len(sys.argv) > 7 else 3.0
cssw = float(sys.argv[8]) if len(sys.argv) > 8 else 430.0

im = Image.open(src).convert('RGB')
k = im.width / cssw
box = (int(x * k), int(y * k), int((x + w) * k), int((y + h) * k))
c = im.crop(box)
c = c.resize((int(c.width * zoom / k), int(c.height * zoom / k)), Image.LANCZOS)
c.save(out)
print(out, c.size)