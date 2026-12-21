# -*- coding: utf-8 -*-
"""Report connected alpha blobs in the lobby plaque cuts, so stray art that
belongs to a neighbouring plaque can be identified and cleared."""
import sys, numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-h"

def blobs(path, thr=24):
    im = Image.open(path).convert("RGBA")
    a = np.array(im)[:, :, 3]
    m = a > thr
    h, w = m.shape
    seen = np.zeros_like(m, bool)
    out = []
    for y in range(h):
        for x in range(w):
            if m[y, x] and not seen[y, x]:
                # flood fill
                stack = [(y, x)]
                seen[y, x] = True
                x0 = x1 = x
                y0 = y1 = y
                n = 0
                while stack:
                    cy, cx = stack.pop()
                    n += 1
                    if cx < x0: x0 = cx
                    if cx > x1: x1 = cx
                    if cy < y0: y0 = cy
                    if cy > y1: y1 = cy
                    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
                        ny, nx = cy+dy, cx+dx
                        if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                out.append((n, x0, y0, x1, y1))
    out.sort(reverse=True)
    return (w, h), out

for name in ("h-p1.png", "h-p2.png", "h-p3.png", "h-p4.png"):
    p = D + "\\" + name
    (w, h), bs = blobs(p)
    print(name, "size", w, h, "blobs", len(bs))
    for n, x0, y0, x1, y1 in bs[:14]:
        print("   area=%6d  box=(%4d,%4d)-(%4d,%4d)" % (n, x0, y0, x1, y1))