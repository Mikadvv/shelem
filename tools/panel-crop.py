"""Crop + blow up named regions of a panel PNG so they can be read visually.

Usage: python tools/panel-crop.py <panel.png> <out.png> x0,y0,x1,y1 [scale]
"""
import sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = (int(v) for v in sys.argv[3].split(","))
s = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0
im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
im.save(out)
print(out, im.size)
