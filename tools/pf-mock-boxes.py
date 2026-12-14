"""Locate the framed cards (and their left/right edges) in the profile mock.

    python tools/pf-mock-boxes.py

The mock is 460x985.  Card borders are mid/dark gold lines on a dark teal
background, so a "gold" mask row-profile spikes on every horizontal border.
"""
import numpy as np
from PIL import Image

MOCK = ".psd-new/mock-profile.jpg"
im = Image.open(MOCK).convert("RGB")
a = np.asarray(im).astype(np.int16)
H, W, _ = a.shape
print("mock", W, "x", H)

r, g, b = a[..., 0], a[..., 1], a[..., 2]
gold = (r > 140) & (g > 105) & (b < 135) & ((r - b) > 45)
rows = gold.sum(axis=1)
cols = gold.sum(axis=0)

# horizontal border lines: long runs of gold
thr = 55
band = rows >= thr
lines = []
i = 0
while i < H:
    if band[i]:
        j = i
        while j + 1 < H and band[j + 1]:
            j += 1
        lines.append((i, j, int(rows[i:j + 1].max())))
        i = j + 1
    else:
        i += 1
print("\nrow lines (start,end,maxcount):")
for s, e, m in lines:
    print(f"  y {s:3d}..{e:3d}  ({e - s + 1:2d} px)  max={m}")

print("\ncandidate cards (pairs of successive lines within 260 px):")
for k in range(len(lines) - 1):
    s1, e1, _ = lines[k]
    s2, e2, _ = lines[k + 1]
    if 20 <= (s2 - s1) <= 260:
        sub = gold[s1:s2 + 1]
        c = sub.sum(axis=0)
        nz = np.nonzero(c >= 2)[0]
        left = int(nz[0]) if len(nz) else -1
        right = int(nz[-1]) if len(nz) else -1
        print(f"  y {s1:3d}..{e2:3d}  h={e2 - s1 + 1:3d}  x {left}..{right}  w={right - left + 1}")

# ---- card fill detection -------------------------------------------------
# A card is a slightly lighter teal plate than the page background, so compare
# the mean brightness of the card's body columns with the background columns.
lum = (0.299 * r + 0.587 * g + 0.114 * b)
inside = lum[:, 40:420].mean(axis=1)
outside = np.concatenate([lum[:, 0:26], lum[:, 434:460]], axis=1).mean(axis=1)
diff = inside - outside
print("\ncard-body runs (inside mean - outside mean > 4):")
band = diff > 4
i = 0
runs2 = []
while i < H:
    if band[i]:
        j = i
        while j + 1 < H and band[j + 1]:
            j += 1
        if j - i >= 8:
            runs2.append((i, j))
        i = j + 1
    else:
        i += 1
for s, e in runs2:
    print(f"  y {s:3d}..{e:3d}  h={e - s + 1:3d}  diff mean {diff[s:e + 1].mean():5.1f} max {diff[s:e + 1].max():5.1f}")

# column profile peaks (vertical borders)
colthr = 60
cb = cols >= colthr
runs = []
i = 0
while i < W:
    if cb[i]:
        j = i
        while j + 1 < W and cb[j + 1]:
            j += 1
        runs.append((i, j))
        i = j + 1
    else:
        i += 1
print("\ncolumn lines (x ranges with >=%d gold px): %s" % (colthr, runs))
