# -*- coding: utf-8 -*-
"""Per-row-normalised measurement of the recesses in a row panel cut.

A tray is darker than the panel around it, but the panel itself is a different
colour in each of the four rows, so a fixed threshold cannot find them.  This
compares every pixel with the panel's own background on the same scan line
(taken from the far right, right of every recess) and labels what is darker.
"""
import sys
from collections import deque

from PIL import Image
import numpy as np


def components(mask, min_size=400):
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    out = []
    for y0 in range(h):
        for x0 in range(w):
            if not mask[y0, x0] or seen[y0, x0]:
                continue
            q = deque([(y0, x0)]); seen[y0, x0] = True; n = 0
            x1 = x2 = x0; y1 = y2 = y0
            while q:
                y, x = q.popleft(); n += 1
                x1 = min(x1, x); x2 = max(x2, x); y1 = min(y1, y); y2 = max(y2, y)
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True; q.append((ny, nx))
            if n >= min_size:
                out.append((n, x1, y1, x2, y2))
    return sorted(out, reverse=True)


for name in sys.argv[1:]:
    im = Image.open(name).convert("RGB")
    a = np.asarray(im).astype(float)
    h, w, _ = a.shape
    lum = a.mean(axis=2)
    base = np.median(lum[:, int(w * 0.965):int(w * 0.99)], axis=1)[:, None]
    mask = lum < (base - 16)
    mask[:, :int(w * 0.02)] = False
    mask[:, int(w * 0.75):] = False        # keep the notch out of the way
    print("==", name.split("\\")[-1])
    for n, x1, y1, x2, y2 in components(mask, 1200)[:6]:
        print("   n=%-6d x %3d..%3d  y %3d..%3d  (%dx%d)   row%% l%.1f t%.1f w%.1f h%.1f   centre y %.1f" % (
            n, x1, x2, y1, y2, x2 - x1 + 1, y2 - y1 + 1,
            100 * x1 / w, 100 * y1 / h, 100 * (x2 - x1 + 1) / w, 100 * (y2 - y1 + 1) / h,
            100 * (y1 + y2) / 2 / h))
