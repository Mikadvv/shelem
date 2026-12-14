# -*- coding: utf-8 -*-
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
F = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
m = F[..., 3] > 0.02
ys, xs = np.where(m)
R = F[ys.min():ys.max() + 1, xs.min():xs.max() + 1][14:423, 19:814]
H, W = R.shape[:2]
half = W // 2
SYM = np.concatenate([R[:, :half + 1], R[:, :half + 1][:, ::-1]], axis=1)[:, :W]
v = SYM[..., :3].mean(axis=2)

print("== top band: mean luminance per (row block, x window) ==")
wins = [("140-200", 140, 200), ("240-295", 240, 295), ("320-470", 320, 470),
        ("510-560", 510, 560), ("600-660", 600, 660)]
print("row " + "".join("%9s" % n for n, _, _ in wins))
for r in range(0, 141, 5):
    print("%3d " % r + "".join("%9.3f" % float(v[r, a:b].mean()) for _, a, b in wins))

print("\n== left band: per-row deviation from the row-150..173 median (rows 150..320) ==")
colmed = np.median(SYM[150:174, 0:52, :3], axis=0)
d = np.abs(SYM[:, 0:52, :3] - colmed[None]).max(axis=(1, 2))
for r in range(150, 321, 4):
    bar = "#" * int(min(d[r], 1.0) * 40)
    print("%3d %.3f %s" % (r, d[r], bar))

print("\n== how far inward does the diamond reach at its widest row? ==")
for r in (170, 190, 210, 230, 250, 262):
    prof = np.abs(SYM[r, 0:120, :3] - colmed[:120]).max(axis=1)
    idx = np.where(prof > 0.10)[0]
    print("row %3d deviant cols: %s" % (r, (int(idx.min()), int(idx.max())) if len(idx) else None))
