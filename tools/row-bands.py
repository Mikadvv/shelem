# -*- coding: utf-8 -*-
"""Measure the empty places inside a row panel cut (s-row1..4.png).

Each panel is 609x202 and carries: a notch at the top right, two recessed trays
down the left, an avatar capsule right of tray 1 and a green capsule right of
tray 2.  Everything below is found by flood-labelling a mask, never by eye, so
the CSS can be set from numbers.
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
            q = deque([(y0, x0)])
            seen[y0, x0] = True
            n = 0
            x1 = x2 = x0
            y1 = y2 = y0
            while q:
                y, x = q.popleft()
                n += 1
                if x < x1: x1 = x
                if x > x2: x2 = x
                if y < y1: y1 = y
                if y > y2: y2 = y
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if n >= min_size:
                out.append((n, x1, y1, x2, y2))
    return sorted(out, reverse=True)


for name in sys.argv[1:]:
    im = Image.open(name).convert("RGB")
    a = np.asarray(im).astype(float)
    h, w, _ = a.shape
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    lum = a.mean(axis=2)
    green = (g > r + 22) & (g > b + 22)
    dark = (lum < 92) & ~green
    print("==", name.split("\\")[-1], im.size)
    print("   green capsule:", end=" ")
    comps = components(green, 300)
    for n, x1, y1, x2, y2 in comps[:3]:
        print("n=%d box x%d..%d y%d..%d (%dx%d pct l%.1f t%.1f w%.1f h%.1f)" % (
            n, x1, x2, y1, y2, x2 - x1 + 1, y2 - y1 + 1,
            100 * x1 / w, 100 * y1 / h, 100 * (x2 - x1 + 1) / w, 100 * (y2 - y1 + 1) / h), end="  ")
    print()
    print("   dark recesses:")
    for n, x1, y1, x2, y2 in components(dark, 1500)[:6]:
        print("      n=%-6d x%d..%d y%d..%d  (%dx%d)  pct l%.1f t%.1f w%.1f h%.1f" % (
            n, x1, x2, y1, y2, x2 - x1 + 1, y2 - y1 + 1,
            100 * x1 / w, 100 * y1 / h, 100 * (x2 - x1 + 1) / w, 100 * (y2 - y1 + 1) / h))
