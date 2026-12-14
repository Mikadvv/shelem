# -*- coding: utf-8 -*-
"""Contact sheet of a kit dir's crops, upscaled so shape errors are visible.

Usage: python tools/kit-sheet.py <dir> <out.png> [--names a.png,b.png] [--cell 260]
"""
import os
import sys
from PIL import Image

d = sys.argv[1]
out = sys.argv[2]
args = sys.argv[3:]
cell = 240
names = None
i = 0
while i < len(args):
    if args[i] == '--cell':
        cell = int(args[i + 1]); i += 2
    elif args[i] == '--names':
        names = args[i + 1].split(','); i += 2
    else:
        i += 1

if names:
    files = [n for n in names if os.path.isfile(os.path.join(d, n))]
else:
    files = sorted(f for f in os.listdir(d)
                   if f.lower().endswith('.png') and not f.startswith('sheet'))
tiles = []
for f in files:
    im = Image.open(os.path.join(d, f)).convert('RGBA')
    bg = Image.new('RGBA', im.size, (255, 0, 255, 255))
    bg.alpha_composite(im)
    bg = bg.convert('RGB')
    s = min(cell / bg.width, cell / bg.height, 1.0)
    t = bg.resize((max(1, int(bg.width * s)), max(1, int(bg.height * s))), Image.LANCZOS)
    tiles.append((f, t))
cols = max(1, int((cell * 4) // cell))
cols = 4
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (cols * cell, rows * (cell + 14)), (30, 30, 34))
from PIL import ImageDraw
dr = ImageDraw.Draw(sheet)
for k, (f, t) in enumerate(tiles):
    cx = (k % cols) * cell
    cy = (k // cols) * (cell + 14)
    sheet.paste(t, (cx + (cell - t.width) // 2, cy + (cell - t.height) // 2))
    dr.text((cx + 3, cy + cell + 1), f[:34], fill=(255, 220, 120))
sheet.save(out)
print(out, sheet.size, len(tiles), 'tiles')
