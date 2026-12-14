"""Zoom a region of the owner's mock, given in the 460-wide comparison frame.

    python tools/mock-zoom.py x0 y0 x1 y1 out.jpg [zoom]
"""
import sys
from PIL import Image

FULL = r"D:\shelem\.psd-new\mock-profile.jpg"

x0, y0, x1, y1, out = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
zoom = float(sys.argv[6]) if len(sys.argv) > 6 else 2.0

im = Image.open(FULL)
s = im.size[0] / 460.0
box = (int(x0 * s), int(y0 * s), int(x1 * s), int(y1 * s))
crop = im.crop(box)
w, h = crop.size
crop = crop.resize((int(w * zoom), int(h * zoom)), Image.LANCZOS)
crop.save(out, quality=93)
print(box, "->", crop.size, out)
