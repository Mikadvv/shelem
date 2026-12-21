# -*- coding: utf-8 -*-
"""Diagnose rect -> blob assignment for tools/cut-kit.py.

Usage: python tools/probe.py <sheet-key> x0,y0,x1,y1 [x0,y0,x1,y1 ...]

Prints every connected component (alpha>60, min_area=60) inside the rect with
its bbox/area, and marks the component that cut-kit.py would currently pick
(the one nearest the rect centre) with a '*'.  Use the other rows to find the
bbox of the blob you actually want, then set that exact bbox as the rect with
mode "r" (or nudge the rect so the wanted blob is nearest the centre).
"""
import os, sys
import numpy as np
from PIL import Image

SRC = r"D:\shelem\استایل جدید"
SHEETS = {
    "hero": "Gemini_Generated_Image_h6r5tah6r5tah6r5.png",
    "kit1": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (1).png",
    "kit2": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png",
    "card": "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png",
    "mdln": "Gemini_Generated_Image_wazzlvwazzlvwazz.png",
}

def components(mask, min_area=60):
    """8-connected union-find labelling -> list of (x0,y0,x1,y1,area)."""
    h, w = mask.shape
    idx = -np.ones((h, w), dtype=np.int32)
    ys, xs = np.nonzero(mask)
    n = int(ys.size)
    if n == 0:
        return []
    idx[ys, xs] = np.arange(n, dtype=np.int32)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        y2, x2 = ys + dy, xs + dx
        ok = (y2 >= 0) & (y2 < h) & (x2 >= 0) & (x2 < w)
        for u, v in zip(idx[ys[ok], xs[ok]].tolist(), idx[y2[ok], x2[ok]].tolist()):
            if v >= 0:
                ra, rb = find(u), find(v)
                if ra != rb:
                    parent[rb] = ra
    roots = np.array([find(i) for i in range(n)], dtype=np.int64)
    _, inv = np.unique(roots, return_inverse=True)
    out = []
    for k in np.nonzero(np.bincount(inv) >= min_area)[0]:
        sel = inv == k
        x0, x1 = int(xs[sel].min()), int(xs[sel].max())
        y0, y1 = int(ys[sel].min()), int(ys[sel].max())
        out.append((x0, y0, x1, y1, int(sel.sum())))
    return out


def main():
    key = sys.argv[1]
    rects = []
    for a in sys.argv[2:]:
        p = [int(v) for v in a.replace(" ", "").split(",")]
        rects.append((p[0], p[1], p[2], p[3]))
    sheet = np.asarray(Image.open(os.path.join(SRC, SHEETS[key])).convert("RGBA"), dtype=np.uint8)
    H, W = sheet.shape[:2]
    for (x0, y0, x1, y1) in rects:
        cx0, cy0 = max(0, x0), max(0, y0)
        cx1, cy1 = min(W - 1, x1), min(H - 1, y1)
        print("\n=== %s  rect %d,%d -> %d,%d  (%dx%d)" % (key, x0, y0, x1, y1, x1 - x0, y1 - y0))
        sub = sheet[cy0:cy1 + 1, cx0:cx1 + 1, 3] > 60
        comps = components(sub, 60)
        if not comps:
            print("   (no components)")
            continue
        mx, my = (cx0 + cx1) / 2.0, (cy0 + cy1) / 2.0
        pick = min(comps, key=lambda c: (abs((c[0] + c[2]) / 2 - mx) + abs((c[1] + c[3]) / 2 - my)))
        comps.sort(key=lambda c: -c[4])
        for c in comps:
            gx0, gy0 = cx0 + c[0], cy0 + c[1]
            gx1, gy1 = cx0 + c[2], cy0 + c[3]
            print("  %s abs %4d,%4d -> %4d,%4d  %4dx%-4d area=%-7d" % (
                "*" if c is pick else " ",
                gx0, gy0, gx1, gy1, gx1 - gx0 + 1, gy1 - gy0 + 1, c[4]))


if __name__ == "__main__":
    main()
