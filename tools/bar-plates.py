# -*- coding: utf-8 -*-
"""Exact plate columns of the four buttons in mz-bar.png (bg = rows below them)."""
import numpy as np
from PIL import Image

P = r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-bar.png"
a = np.asarray(Image.open(P).convert("RGB")).astype(np.float32)
H, W = a.shape[:2]
lum = a.mean(axis=2)
bg = np.median(lum[68:82, :], axis=0)          # bar background per column
plate = (lum[6:66, :] > (bg + 10)[None, :]).sum(axis=0)
on = plate > 20
groups, s = [], None
for i, v in enumerate(on):
    if v and s is None:
        s = i
    elif not v and s is not None:
        groups.append((s, i - 1)); s = None
if s is not None:
    groups.append((s, len(on) - 1))
groups = [g for g in groups if g[1] - g[0] > 6]
print("W,H", W, H)
for x0, x1 in groups:
    print("plate %3d..%3d  left %.3f%%  width %.3f%%  right %.3f%%  centre %.3f%%"
          % (x0, x1, 100 * x0 / W, 100 * (x1 - x0 + 1) / W, 100 * (x1 + 1) / W,
             100 * (x0 + x1 + 1) / 2 / W))
# the input pill on the left half, same method
pcol = (lum[10:70, :] > (bg + 4)[None, :]).sum(axis=0)
ps = None
runs = []
for i in range(0, 380):
    if pcol[i] > 4 and ps is None:
        ps = i
    elif pcol[i] <= 4 and ps is not None:
        runs.append((ps, i - 1)); ps = None
if ps is not None:
    runs.append((ps, 379))
for x0, x1 in runs:
    if x1 - x0 > 20:
        print("pill %3d..%3d  left %.3f%%  width %.3f%% right %.3f%%"
              % (x0, x1, 100 * x0 / W, 100 * (x1 - x0 + 1) / W, 100 * (x1 + 1) / W))
        ys = np.where(pcol[x0:x1 + 1].max() and (lum[:, x0:x1 + 1] > (bg[x0:x1 + 1] + 4)[None, :]).sum(axis=1) > (x1 - x0) // 2)[0]
        print("     rows", ys.min(), ys.max(), " top %.3f%% height %.3f%%"
              % (100 * ys.min() / H, 100 * (ys.max() - ys.min() + 1) / H))

# vertical extent of the plates
rows = (lum[:, groups[0][0]:groups[-1][1]] > 0)
plate_rows = (lum[:, [g[0] for g in groups]] > (bg[[g[0] for g in groups]] + 10))
ys = np.where(plate_rows.any(axis=1))[0]
print("plate rows", ys.min(), ys.max(), " top %.3f%% height %.3f%%"
      % (100 * ys.min() / H, 100 * (ys.max() - ys.min() + 1) / H))
