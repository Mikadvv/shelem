# -*- coding: utf-8 -*-
"""Uniform slicing of the supplied design sheets into readable bands.

Crops the sheet to x=32..724 (the design's content width, 756-32-32) and slices
vertically into N equal bands, each written at 50% scale.
Also writes a full-height 25%-scale overview.

Usage: python tools/slice-sheet.py "<sheet.png>" <tag> [N]
"""
import os
import sys
from PIL import Image

src = sys.argv[1]
tag = sys.argv[2]
N = int(sys.argv[3]) if len(sys.argv) > 3 else 6
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.psd-new')
img = Image.open(src).convert('RGB')
W, H = img.size
band = H // N
for i in range(N):
    y0 = i * band
    y1 = H if i == N - 1 else (i + 1) * band
    c = img.crop((0, y0, W, y1))
    c = c.resize((c.width // 2, c.height // 2), Image.LANCZOS)
    p = os.path.join(OUT, '%s-b%d.png' % (tag, i))
    c.save(p)
    print('%s  sheet y %d..%d   %.4f..%.4f' % (p, y0, y1, y0 / H, y1 / H))
o = img.resize((W // 4, H // 4), Image.LANCZOS)
op = os.path.join(OUT, '%s-full.png' % tag)
o.save(op)
print(op, o.size)
