#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Measure a design sheet: page ground colour, horizontal content bands, and the
palette of each band. Used to lay the app out to the owner's mocks exactly.

    python tools/mock-probe.py <image> [--bands N] [--x0 f --x1 f]

Prints, in CSS-ready terms:
  * ground   : the median colour of the outer 12px frame (the page background)
  * rows     : contiguous row-bands whose pixels differ from the ground
  * bands    : each band as y0,y1 + height fraction + its dominant colours
All colours are #rrggbb. Everything is expressed as a fraction of height too, so
the numbers can go straight into calc(var(--W) * f).
"""
import sys, colorsys
import numpy as np
from PIL import Image

def hexs(rgb):
    return "#%02x%02x%02x" % tuple(int(v) for v in rgb)

def main(argv):
    path = argv[0]
    src = Image.open(path).convert("RGB")
    W, H = src.size
    a = np.asarray(src).astype(np.int16)
    ring = 12
    border = np.concatenate([a[:ring].reshape(-1, 3), a[-ring:].reshape(-1, 3),
                             a[:, :ring].reshape(-1, 3), a[:, -ring:].reshape(-1, 3)])
    ground = np.median(border, axis=0)
    print("file      %s  %dx%d" % (path, W, H))
    print("ground    %s   (rgb %d,%d,%d)" % (hexs(ground), *ground.astype(int)))

    # rows that carry content: mean absolute distance from the ground
    d = np.abs(a - ground).mean(axis=2)          # H x W
    rowmax = d.max(axis=1)
    busy = rowmax > 42
    spans, y = [], 0
    while y < H:
        if busy[y]:
            y0 = y
            while y < H and busy[y]:
                y += 1
            spans.append((y0, y - 1))
        y += 1
    # merge bands separated by a short gap
    merged = []
    for s in spans:
        if merged and s[0] - merged[-1][1] <= 6:
            merged[-1] = (merged[-1][0], s[1])
        else:
            merged.append(list(s) if False else (s[0], s[1]))
    print("rows busy %d bands" % len(merged))
    for (y0, y1) in merged:
        band = a[y0:y1 + 1]
        flat = band.reshape(-1, 3)
        q = (flat // 24).astype(np.int32)
        key = q[:, 0] * 400 + q[:, 1] * 20 + q[:, 2]
        uniq, cnt = np.unique(key, return_counts=True)
        order = np.argsort(-cnt)[:4]
        cols = []
        for i in order:
            m = key == uniq[i]
            mean = flat[m].mean(axis=0)
            cols.append("%s %4.1f%%" % (hexs(mean), 100.0 * cnt[i] / len(flat)))
        # horizontal extent of content in this band
        xs = np.where(d[y0:y1 + 1].max(axis=0) > 42)[0]
        x0, x1 = (int(xs[0]), int(xs[-1])) if len(xs) else (0, W - 1)
        print("  y %4d-%-4d h=%-4d  y/H %5.3f-%5.3f  x %4d-%-4d  x/W %5.3f-%5.3f | %s"
              % (y0, y1, y1 - y0 + 1, y0 / H, (y1 + 1) / H, x0, x1, x0 / W, (x1 + 1) / W,
                 "  ".join(cols)))

if __name__ == "__main__":
    main(sys.argv[1:])
