# -*- coding: utf-8 -*-
"""Try a texture-preserving fill for the cleared digits and compare."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
body = src[BY0:1601, BX0:1040].copy()
lum = body.mean(axis=2)

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

def vertical_interp(block, mask):
    h, w, _ = block.shape
    out = block.copy()
    for x in range(w):
        col = mask[:, x]
        if not col.any():
            continue
        y = 0
        while y < h:
            if not col[y]:
                y += 1
                continue
            s = y
            while y < h and col[y]:
                y += 1
            e = y - 1
            a = out[max(0, s - 1), x] if s > 0 else out[min(h - 1, e + 1), x]
            b = out[min(h - 1, e + 1), x] if e < h - 1 else a
            n = e - s + 1
            for k in range(n):
                t = (k + 1) / (n + 1)
                out[s + k, x] = a * (1 - t) + b * t
    return out

def horiz_copy(block, x0, x1, y0, y1, dx, feather=10):
    """Copy the same rows from `dx` px to the left, feathering both vertical
    edges so the seam disappears."""
    out = block.copy()
    srcp = block[y0:y1 + 1, x0 - dx:x1 + 1 - dx]
    dst = out[y0:y1 + 1, x0:x1 + 1]
    w = x1 - x0 + 1
    t = np.ones(w, np.float32)
    for k in range(feather):
        s = 0.5 * (1 - np.cos(np.pi * (k + 1) / (feather + 1)))
        t[k] = s
        t[-1 - k] = s
    out[y0:y1 + 1, x0:x1 + 1] = dst * (1 - t)[None, :, None] + srcp * t[None, :, None]
    return out

dm = np.zeros(body.shape[:2], bool)
dm[122:186, 308:358] = lum[122:186, 308:358] > 100
V = vertical_interp(body.copy(), dilate(dm, 3))
H = horiz_copy(body.copy(), 300, 366, 124, 184, 68, feather=12)

x0, x1, y0, y1 = 270, 420, 118, 190
tiles = []
for name, arr in [("orig", body), ("vert", V), ("horiz", H)]:
    c = arr[y0:y1, x0:x1]
    tiles.append(c)
    tiles.append(np.full((c.shape[0], 6, 3), 255, np.float32))
strip = np.concatenate(tiles[:-1], axis=1)
Image.fromarray(np.clip(strip, 0, 255).astype(np.uint8)) \
    .resize((strip.shape[1] * 4, strip.shape[0] * 4), Image.NEAREST) \
    .save(OUT + "cmp-digits3.png")
print("orig | vert | horiz ->", strip.shape)
