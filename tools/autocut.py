# -*- coding: utf-8 -*-
"""Auto-cut distinct elements out of a supplied design sheet.

The sheets are an AI-rendered design on a flat-ish grey stone ground.  Every
element (panel, bar, capsule, tile, icon, medallion) is a saturated or bright
cluster sitting on that ground, so a chroma + local-contrast mask plus a
connected-component pass yields exact element bounding boxes.

Usage:
  python tools/autocut.py <sheet.png> <outdir> [--tag P] [--min-area N]
                          [--pad N] [--halo N] [--crop x0,x1]
Writes <P><NNN>.png crops plus <outdir>/index.txt with the boxes.
"""
import os
import sys
import numpy as np
from PIL import Image

src = sys.argv[1]
out = sys.argv[2]
args = sys.argv[3:]
tag = 'e'
min_area = 700
pad = 2
halo = 3
crop = None
i = 0
while i < len(args):
    if args[i] == '--tag':
        tag = args[i + 1]; i += 2
    elif args[i] == '--min-area':
        min_area = int(args[i + 1]); i += 2
    elif args[i] == '--pad':
        pad = int(args[i + 1]); i += 2
    elif args[i] == '--halo':
        halo = int(args[i + 1]); i += 2
    elif args[i] == '--crop':
        crop = [int(v) for v in args[i + 1].split(',')]; i += 2
    else:
        i += 1

img = Image.open(src).convert('RGB')
W, H = img.size
if crop:
    img = img.crop((crop[0], 0, crop[1], H))
img = np.asarray(img).astype(np.float32)
h, w, _ = img.shape
mx = img.max(axis=2)
mn = img.min(axis=2)
chroma = mx - mn                       # saturation-ish
val = mx / 255.0

# grey stone ground: low chroma AND mid luminance; also treat near-black/near-white
# flat gutters as ground.
ground = (chroma < 26) & (val > 0.18) & (val < 0.92)
mask = ~ground

# remove lone speckles: an element must have >= 8 mask px in its 3x3 neighbourhood
cnt = np.zeros((h, w), np.int16)
for dy in (-1, 0, 1):
    for dx in (-1, 0, 1):
        cnt += np.roll(np.roll(mask, dy, 0), dx, 1).astype(np.int16)
mask = mask & (cnt >= 6)

# connected components on a 4x downsampled mask (fast), then coords x4 back
S = 4

def block_or(m):
    hh = (m.shape[0] // S) * S
    ww = (m.shape[1] // S) * S
    return m[:hh, :ww].reshape(hh // S, S, ww // S, S).any(axis=(1, 3))

small = block_or(mask)
sh, sw = small.shape
lab = np.zeros((sh, sw), np.int8)
boxes = []
ys, xs = np.nonzero(small)
for y0, x0 in zip(ys, xs):
    if lab[y0, x0]:
        continue
    lab[y0, x0] = 1
    stack = [(y0, x0)]
    miny = maxy = y0
    minx = maxx = x0
    n = 0
    while stack:
        y, x = stack.pop()
        n += 1
        if y < miny: miny = y
        if y > maxy: maxy = y
        if x < minx: minx = x
        if x > maxx: maxx = x
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < sh and 0 <= xx < sw and small[yy, xx] and not lab[yy, xx]:
                lab[yy, xx] = 1
                stack.append((yy, xx))
    if n >= min_area / (S * S):
        boxes.append([minx * S, miny * S, (maxx + 1) * S, (maxy + 1) * S, n * S * S])

if not os.path.isdir(out):
    os.makedirs(out)
lines = []
for k, (x0, y0, x1, y1, n) in enumerate(boxes):
    # grow by pad then clip; the halo keeps soft shadows from being cut off
    bx0 = max(0, x0 - halo)
    by0 = max(0, y0 - halo)
    bx1 = min(w, x1 + halo)
    by1 = min(h, y1 + halo)
    gx0 = max(0, x0 - halo - pad)
    gy0 = max(0, y0 - halo - pad)
    gx1 = min(w, x1 + halo + pad)
    gy1 = min(h, y1 + halo + pad)
    full = Image.open(src).convert('RGBA')
    if crop:
        full = full.crop((crop[0], 0, crop[1], H))
    c = full.crop((gx0, gy0, gx1, gy1))
    name = '%s%03d.png' % (tag, k)
    c.save(os.path.join(out, name))
    ox = (crop[0] if crop else 0)
    lines.append('%s  x %d..%d y %d..%d  (%dx%d)  nx %.4f..%.4f ny %.4f..%.4f  px%d'
                 % (name, gx0 + ox, gx1 + ox, gy0, gy1, gx1 - gx0, gy1 - gy0,
                    (gx0 + ox) / 756.0, (gx1 + ox) / 756.0, gy0 / 1344.0, gy1 / 1344.0, n))
with open(os.path.join(out, 'index.txt'), 'w') as f:
    f.write('sheet %s  %dx%d  crop %s\n' % (os.path.basename(src), W, H, crop))
    f.write('\n'.join(lines) + '\n')
print('sheet %dx%d  ground %.1f%%  %d elements >= %d px'
      % (W, H, 100.0 * ground.mean(), len(boxes), min_area))
print('\n'.join(lines))
