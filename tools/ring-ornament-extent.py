# -*- coding: utf-8 -*-
"""Locate the crest / diamond ornament extents on the composed plate.

The rail lines are horizontal (row-constant) and the side rails are vertical
(column-constant), so an ornament shows up as a row (resp. column) whose profile
deviates from the band's clean median.  No colour heuristics needed.
"""
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
F = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
m = F[..., 3] > 0.02
ys, xs = np.where(m)
R = F[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
R = R[14:423, 19:814]
H, W = R.shape[:2]
half = W // 2
SYM = np.concatenate([R[:, :half + 1], R[:, :half + 1][:, ::-1]], axis=1)[:, :W]
print("rail box %dx%d" % (W, H))

# ---- crest: deviating COLUMNS in the top band -------------------------------
band = SYM[6:90, :, :3]                       # rows well inside the top rail
med = np.median(band[:, 130:300], axis=1, keepdims=True)   # clean reference profile
dev = np.abs(band - med).max(axis=(0, 2))
hot = dev > 0.10
runs, s = [], None
for i, v in enumerate(hot):
    if v and s is None:
        s = i
    if not v and s is not None:
        if i - s >= 3:
            runs.append((s, i - 1))
        s = None
if s is not None:
    runs.append((s, W - 1))
print("crest cols (rows 6..90 deviating >0.10):", runs)

# crest rows: inside cols 320..475, compare to the clean column profile
if runs:
    c0, c1 = runs[0]
else:
    c0, c1 = 300, 496
cc = SYM[0:120, c0:c1 + 1, :3]
ref = np.median(SYM[0:120, 130:300, :3], axis=1)          # per-row clean colour
d2 = np.abs(cc - ref[:, None, :]).max(axis=(1, 2))
rr = np.where(d2 > 0.12)[0]
print("crest rows:", (int(rr.min()), int(rr.max())) if len(rr) else None)

# ---- diamond: deviating ROWS in the left band --------------------------------
lb = SYM[:, 0:52, :3]
colmed = np.median(lb[150:174], axis=0)                    # clean rows just above
d3 = np.abs(lb - colmed[None]).max(axis=(1, 2))
rr2 = np.where(d3 > 0.10)[0]
rr2 = rr2[(rr2 > 140) & (rr2 < H - 5)]
# group into runs
groups, s = [], None
prev = None
for v in rr2:
    v = int(v)
    if s is None:
        s = v
    elif v - prev > 4:
        groups.append((s, prev)); s = v
    prev = v
if s is not None:
    groups.append((s, prev))
print("left band deviating row runs:", groups)
if groups:
    g = max(groups, key=lambda t: t[1] - t[0])
    print("  -> diamond rows", g)
    y0, y1 = g
    sub = SYM[y0:y1 + 1, 0:52, :3]
    coldev = np.abs(sub - colmed[None]).max(axis=(0, 2))
    print("  diamond cols (max dev per col):", [round(float(v), 3) for v in coldev[:52:4]])
    print("  outward protrusion check, cols 0..20 max dev %.3f" % float(coldev[:21].max()))
    print("  inner reach: cols 20..52 max dev %.3f" % float(coldev[20:52].max()))

# ---- does the top rail keep its lines through the crest zone? ---------------
print("\ntop rows 0..14 profile at cols 150 vs 400 (mean):",
      np.round(SYM[0:14, 150, :3].mean(0), 3), np.round(SYM[0:14, 400, :3].mean(0), 3))
