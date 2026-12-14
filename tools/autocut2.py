# -*- coding: utf-8 -*-
"""Auto-cut distinct elements out of a supplied design sheet (v2).

Same idea as autocut.py but on a 2x downsample and with the ground threshold
tuned for the grey stone sheets, so touching elements separate.

Usage: python tools/autocut2.py <sheet.png> <outdir> [--tag P] [--min-area N]
                               [--pad N] [--halo N]
"""
import os
import sys
import numpy as np
from PIL import Image

src = sys.argv[1]
out = sys.argv[2]
args = sys.argv[3:]
tag = 'e'
min_area = 900
pad = 2
halo = 3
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
    else:
        i += 1

full = Image.open(src).convert('RGBA')
W, H = full.size
arr = np.asarray(full.convert('RGB')).astype(np.float32)
mx = arr.max(axis=2)
mn = arr.min(axis=2)
chroma = mx - mn
val = mx / 255.0
ground = (chroma < 22) & (val > 0.20) & (val < 0.90)
mask = ~ground

S = 2
h = (mask.shape[0] // S) * S
w = (mask.shape[1] // S) * S
small = mask[:h, :w].reshape(h // S, S, w // S, S).any(axis=(1, 3))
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
    if n * S * S >= min_area:
        boxes.append([minx * S, miny * S, (maxx + 1) * S, (maxy + 1) * S, n * S * S])

if not os.path.isdir(out):
    os.makedirs(out)
lines = []
for k, (x0, y0, x1, y1, n) in enumerate(boxes):
    gx0 = max(0, x0 - halo - pad); gy0 = max(0, y0 - halo - pad)
    gx1 = min(W, x1 + halo + pad); gy1 = min(H, y1 + halo + pad)
    name = '%s%03d.png' % (tag, k)
    full.crop((gx0, gy0, gx1, gy1)).save(os.path.join(out, name))
    lines.append('%s  x %d..%d y %d..%d  (%dx%d)  nx %.4f..%.4f ny %.4f..%.4f  px%d'
                 % (name, gx0, gx1, gy0, gy1, gx1 - gx0, gy1 - gy0,
                    gx0 / W, gx1 / W, gy0 / H, gy1 / H, n))
with open(os.path.join(out, 'index.txt'), 'w') as f:
    f.write('sheet %s  %dx%d\n' % (os.path.basename(src), W, H))
    f.write('\n'.join(lines) + '\n')
print('sheet %dx%d  ground %.1f%%  %d elements >= %d px'
      % (W, H, 100.0 * ground.mean(), len(boxes), min_area))
print('\n'.join(lines))
