# -*- coding: utf-8 -*-
"""Overlay the computed glyph mask on the quick lens so its extent is unambiguous."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
img = src[BY0:1601, BX0:1040]
bh, bw, _ = img.shape
lum = img.mean(axis=2)
gold = (img[..., 0] > 145) & (img[..., 1] > 105) & (img[..., 2] < 150) & (img[..., 0] - img[..., 2] > 50)
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx
cy, cx = 1240.63, 210.30
r = np.hypot(ry - cy, rx - cx)


def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m


ink = (lum > 92) | gold
box = np.zeros((bh, bw), bool)
box[1205 - BY0:1295 - BY0 + 1, 125 - BX0:240 - BX0 + 1] = True
raw = ink & box & (r < 56)
gm = dilate(raw, 5)
print("raw ink px", int(raw.sum()), "dilated", int(gm.sum()))
ys, xs = np.where(raw)
print("raw bbox ref x %d..%d y %d..%d" % (xs.min() + BX0, xs.max() + BX0,
                                           ys.min() + BY0, ys.max() + BY0))
ys, xs = np.where(gm)
print("dil bbox ref x %d..%d y %d..%d" % (xs.min() + BX0, xs.max() + BX0,
                                           ys.min() + BY0, ys.max() + BY0))
# radial extent of the raw ink: is it clipped by r<56?
rr = r[raw]
print("raw ink radius %.1f..%.1f" % (rr.min(), rr.max()))
# column runs of the raw ink
cols = raw.sum(0)
runs, x = [], 0
while x < len(cols):
    if cols[x] == 0:
        x += 1
        continue
    s = x
    while x < len(cols) and cols[x] > 0:
        x += 1
    runs.append((s + BX0, x - 1 + BX0))
print("raw ink column runs (ref x):", runs)

tile = img[1180 - BY0:1305 - BY0, 120 - BX0:300 - BX0].copy()
ov = tile.copy()
sub = gm[1180 - BY0:1305 - BY0, 120 - BX0:300 - BX0]
ov[sub] = ov[sub] * 0.5 + np.array([255, 0, 0]) * 0.5
rawsub = raw[1180 - BY0:1305 - BY0, 120 - BX0:300 - BX0]
ov[rawsub] = np.array([0, 255, 255])
row = np.concatenate([tile.astype(np.uint8),
                      np.full((tile.shape[0], 6, 3), 255, np.uint8), ov.astype(np.uint8)], axis=1)
Image.fromarray(row).resize((row.shape[1] * 4, row.shape[0] * 4), Image.NEAREST) \
    .save(OUT + "quick-maskov.png")
print("wrote quick-maskov.png")
