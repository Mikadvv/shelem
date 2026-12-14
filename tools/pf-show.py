"""Show a kit cut on magenta, at a zoom, to see its alpha and its real proportions.

    python tools/pf-show.py <png> zoom out.jpg [out_h]
"""
import sys, os
from PIL import Image

src, zoom, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
h = int(sys.argv[4]) if len(sys.argv) > 4 else 0
im = Image.open(src).convert("RGBA")
if h:
    im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
im = im.resize((round(im.width * zoom), round(im.height * zoom)), Image.LANCZOS)
canvas = Image.new("RGB", (im.width + 16, im.height + 16), (255, 0, 255))
canvas.paste(im, (8, 8), im)
canvas.save(out, quality=88)
print(src, Image.open(src).size, "->", canvas.size, os.path.getsize(out), "bytes")
