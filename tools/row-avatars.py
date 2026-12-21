# -*- coding: utf-8 -*-
"""Find the avatar capsule in a row panel cut by finding the avatar circles.

The three avatars are photographs: saturated, mid-luminance, and unlike anything
else in the cut (which is flat bronze with gold rims and gold coin discs).  The
coin discs are gold and sit at the far left, so anything saturated left of 25 %
of the width is ignored.
"""
import sys
from collections import deque

from PIL import Image
import numpy as np


def components(mask, min_size=120):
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
    mx = a.max(axis=2); mn = a.min(axis=2)
    sat = mx - mn
    lum = a.mean(axis=2)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    gold = (r > g) & (g > b) & (sat > 45)
    av = (sat > 45) & (lum > 55) & (lum < 205) & ~gold
    av[:, :int(w * 0.25)] = False
    print("==", name.split("\\")[-1])
    for n, x1, y1, x2, y2 in components(av, 150)[:4]:
        print("   avatar n=%-6d x %3d..%3d y %3d..%3d (%dx%d)  row%% l%.1f t%.1f w%.1f h%.1f  cy%.1f" % (
            n, x1, x2, y1, y2, x2 - x1 + 1, y2 - y1 + 1,
            100 * x1 / w, 100 * y1 / h, 100 * (x2 - x1 + 1) / w, 100 * (y2 - y1 + 1) / h,
            100 * (y1 + y2) / 2 / h))
