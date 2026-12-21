# -*- coding: utf-8 -*-
"""Downscale an image so a vision read stays well under the request budget.

    python tools/shrink.py <in> <out.jpg|out.png> [maxwidth]
"""
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
maxw = int(sys.argv[3]) if len(sys.argv) > 3 else 430
im = Image.open(src).convert("RGB")
if im.width > maxw:
    im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
if dst.lower().endswith(".jpg"):
    im.save(dst, quality=82, optimize=True)
else:
    im.save(dst, optimize=True)
print(dst, im.size)
