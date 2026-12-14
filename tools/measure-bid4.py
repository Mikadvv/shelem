# -*- coding: utf-8 -*-
"""Measure the dynamic text boxes inside the body art, and the damask period."""
import os
import numpy as np
from PIL import Image
REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
BX0, BY0 = 41, 946          # body crop origin
L, T, SW = 37, 812, 1007

body = src[BY0:1601, BX0:1040]
bh, bw, _ = body.shape
print("body art %dx%d" % (bw, bh))

lum = body.mean(axis=2)

def bbox(x0, x1, y0, y1, thresh, tag):
    sub = lum[y0:y1, x0:x1]
    m = sub > thresh
    ys = np.where(m.sum(axis=1) > 1)[0]
    xs = np.where(m.sum(axis=0) > 1)[0]
    if not len(ys):
        print("  %-18s none" % tag); return None
    box = (x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max())
    print("  %-18s local x %3d..%3d (w %3d)  y %3d..%3d (h %3d)   ref x %d..%d y %d..%d" % (
        tag, box[0], box[1], box[1] - box[0] + 1, box[2], box[3], box[3] - box[2] + 1,
        box[0] + BX0, box[1] + BX0, box[2] + BY0, box[3] + BY0))
    return box

print("\n-- text bboxes in body art")
p1 = bbox(20, 980, 2, 128, 120, "paragraph (white)")
g1 = bbox(20, 980, 128, 200, 90, "grey last-bid line")
print("\n-- grey line horizontal runs (local y):")
for y in range(128, 200, 6):
    row = lum[y, :]
    m = row > 90
    idx = np.where(m)[0]
    if len(idx):
        print("   y=%3d  x %d..%d  count=%d" % (y, idx.min(), idx.max(), len(idx)))

print("\n-- cartouche plate interior (bright rim excluded)")
c = body[230:380, 390:690]
cl = c.mean(axis=2)
print("   dark interior pixel bbox:")
m = cl < 80
ys = np.where(m.sum(axis=1) > 3)[0]; xs = np.where(m.sum(axis=0) > 3)[0]
print("   local x %d..%d  y %d..%d" % (390 + xs.min(), 390 + xs.max(), 230 + ys.min(), 230 + ys.max()))
# rows that are fully clean of glyph (no bright pixels) inside the plate
gold = (c[..., 0] > 150) & (c[..., 1] > 110) & (c[..., 2] < 150) & (c[..., 0] - c[..., 2] > 55)
rows = gold.sum(axis=1)
print("   gold-glyph rows inside plate (local y):", [230 + i for i, v in enumerate(rows) if v > 2][:3],
      "...", [230 + i for i, v in enumerate(rows) if v > 2][-3:])

print("\n-- damask period check (clean band local y 380..460)")
band = lum[380:465, 60:900]
prof = band.mean(axis=1)
prof = prof - prof.mean()
ac = np.correlate(prof, prof, mode="full")[len(prof) - 1:]
peaks = [(i, ac[i]) for i in range(6, 60) if ac[i] > ac[i - 1] and ac[i] > ac[i + 1]]
print("   vertical period candidates:", sorted(peaks, key=lambda p: -p[1])[:4])
col = lum[380:465, :].mean(axis=0)
col = col - col.mean()
ac2 = np.correlate(col, col, mode="full")[len(col) - 1:]
peaks2 = [(i, ac2[i]) for i in range(10, 120) if ac2[i] > ac2[i - 1] and ac2[i] > ac2[i + 1]]
print("   horizontal period candidates:", sorted(peaks2, key=lambda p: -p[1])[:4])

print("\n-- clean bands available (rows with no bright pixels, local y)")
r = (lum > 95).sum(axis=1)
free = np.where(r < 3)[0]
groups = []
if len(free):
    s = free[0]; p = free[0]
    for i in free[1:]:
        if i - p > 2:
            groups.append((s, p)); s = i
        p = i
    groups.append((s, p))
for g in groups:
    if g[1] - g[0] > 20:
        print("   y %3d..%3d  (h %d)" % (g[0], g[1], g[1] - g[0] + 1))