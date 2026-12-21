# -*- coding: utf-8 -*-
"""Measure the composed profile card-frame (docs/screens/plate-src.png):
rail thickness, inner mat rectangle, filigree extents, crest + tab bboxes."""
import numpy as np
from PIL import Image

P = r"D:\shelem\docs\screens\plate-src.png"
acc = np.array(Image.open(P).convert("RGBA"), np.float32) / 255.0
A = acc[..., 3]
ys, xs = np.where(A > 0.02)
x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
F = acc[y0:y1 + 1, x0:x1 + 1]
H0, W0 = F.shape[:2]
print("frame box x%d..%d y%d..%d  %dx%d" % (x0, x1, y0, y1, W0, H0))

r, g, b, a = F[..., 0], F[..., 1], F[..., 2], F[..., 3]
GOLD = (a > 0.5) & (r > 0.42) & (r > b * 1.25)          # gold ornament / rail
TEAL = (a > 0.5) & ~GOLD                                 # body / dark parts


def runs(mask, gap=3):
    idx = np.where(mask)[0]
    if len(idx) == 0:
        return []
    out, s, p = [], idx[0], idx[0]
    for i in idx[1:]:
        if i - p > gap:
            out.append((int(s), int(p))); s = i
        p = i
    out.append((int(s), int(p)))
    return out


# --- gold column extents per sampled row, in the left / right outer bands
print("\nLEFT band gold cols (rows every 15):")
for y in range(0, H0, 15):
    rr = runs(GOLD[y, 0:330])
    print("  y%-4d %s" % (y, rr[:4]))
print("\nRIGHT band gold cols (cols W-330..W, rows every 15):")
for y in range(0, H0, 15):
    rr = runs(GOLD[y, W0 - 330:W0])
    print("  y%-4d %s" % (y, [(W0 - 330 + s, W0 - 330 + e) for s, e in rr[:4]]))

# --- top / bottom bands: gold row extents per sampled column
print("\nTOP band gold rows (cols every 20):")
for x in range(0, W0, 20):
    rr = runs(GOLD[0:120, x])
    print("  x%-4d %s" % (x, rr[:4]))

# --- inner mat rectangle: scan a plain column / row for gold lines
print("\nmat line via col 430 gold rows:", runs(GOLD[:, 430]))
print("mat line via col 300 gold rows:", runs(GOLD[:, 300]))
print("mat line via row 500 gold cols:", runs(GOLD[500, :]))
print("mat line via row 950 gold cols:", runs(GOLD[950, :]))

# --- body area: where is the teal body (per row) width
print("\nbody row extents (col range where TEAL count>200):")
prev = None
for y in range(0, H0, 10):
    rr = runs(TEAL[y, :], gap=6)
    big = [t for t in rr if t[1] - t[0] > 150]
    cur = big[0] if big else None
    if cur != prev:
        print("  y%-4d %s" % (y, big[:3]))
        prev = cur

# --- crest: ink above the plain rail top line, sampled over middle columns
top_line = []
for x in range(240, 560, 4):
    idx = np.where(A[:, x] > 0.35)[0]
    top_line.append((x, int(idx[0]) if len(idx) else -1))
base = max(t for _, t in top_line)
print("\ntop-of-ink baseline y=%d ; columns rising above:" % base)
print("  ", [(x, t) for x, t in top_line if t < base - 3][:40])

# --- tab: ink to the right of the crest but above the baseline
tab_rows = []
for x in range(430, W0, 6):
    idx = np.where(A[0:90, x] > 0.35)[0]
    tab_rows.append((x, int(idx[0]) if len(idx) else -1))
xt = [x for x, t in tab_rows if 0 <= t < base - 3]
print("  tab candidate cols (ink above baseline):", xt[:6], "...", xt[-6:] if xt else [])
for y in range(0, 100, 6):
    rr = runs(GOLD[y, 400:W0], gap=4)
    print("  tab row y%-3d gold 400..W: %s" % (y, [(400 + s, 400 + e) for s, e in rr[:4]]))

# --- diamonds on the side rails: rows where ink extends outside the rail line
leftx = [(y, int(np.where(A[y, :] > 0.35)[0][0])) for y in range(0, H0, 6)]
lx = min(t for _, t in leftx)
print("\nleft-outline min x=%d ; rows sticking out:" % lx)
print("  ", [(y, t) for y, t in leftx if t < lx + 0][:30])
