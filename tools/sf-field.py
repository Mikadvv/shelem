"""The plate's free text field per variant: the run of dark navy columns between
the star badge on the left and the little star at the plate's right end — so the
live name's slot can be the same on both variants and as wide as his art allows."""
import numpy as np
from PIL import Image
from collections import deque

FRAME = r"D:\shelem\استایل جدید\frame.png"
a = np.asarray(Image.open(FRAME).convert("RGB")).astype(np.float64)
ORIGIN = {"gold": (267, 521), "silver": (824, 522)}

for name, (ox, oy) in ORIGIN.items():
    sub = a[oy + 400:oy + 470, ox + 120:ox + 350]
    R, G, B = sub[..., 0], sub[..., 1], sub[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    navy = (lum < 95) & (R - B < 45)          # the plate's dark field
    gold = (R - B > 45) & (lum > 120)         # badge + rim + end star
    colNavy = navy.mean(axis=0)
    colGold = gold.mean(axis=0)
    # the longest run of columns where navy dominates and gold is absent
    best, run = (0, 0, 0), None
    for i in range(len(colNavy)):
        ok = colNavy[i] > 0.5 and colGold[i] < 0.2
        if ok and run is None:
            run = i
        if (not ok or i == len(colNavy) - 1) and run is not None:
            end = i if not ok else i + 1
            if end - run > best[1] - best[0]:
                best = (run, end, 0)
            run = None
    x0c, x1c = best[0] + 120, best[1] + 120
    print(f"{name}: free navy field canvas x {x0c}..{x1c - 1}  ({x1c - x0c} px)")
    print(f"   as W fractions: left {x0c/415*0.28932:.5f}W  width {(x1c-x0c)/415*0.28932:.5f}W")
    # gold elements on the right half of the plate: columns with gold
    cols = [i + 120 for i in range(len(colGold)) if colGold[i] > 0.05 and i + 120 > 240]
    if cols:
        print(f"   gold present from canvas x {min(cols)} upward (plate end star / rim)")


def comps(mask):
    seen = np.zeros(mask.shape, bool)
    out = []
    H, W = mask.shape
    for yy in range(H):
        for xx in range(W):
            if mask[yy, xx] and not seen[yy, xx]:
                q = deque([(yy, xx)]); seen[yy, xx] = True; px = []
                while q:
                    cy, cx = q.popleft(); px.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
                out.append(px)
    return out


for name, (ox, oy) in ORIGIN.items():
    sub = a[oy + 405:oy + 470, ox + 250:ox + 350]
    R, B = sub[..., 0], sub[..., 2]
    lum = 0.299 * R + 0.587 * sub[..., 1] + 0.114 * B
    gold = (R - B > 45) & (lum > 120)
    cs = [c for c in comps(gold) if 20 < len(c) < 400]
    print(f"{name}: bright-gold blobs on the plate's right end:")
    for c in cs:
        ys = [p[0] for p in c]; xs = [p[1] for p in c]
        print(f"    n={len(c):4d} canvas box=({min(xs)+250},{min(ys)+405},{max(xs)+250},{max(ys)+405})")
