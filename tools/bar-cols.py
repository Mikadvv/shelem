# -*- coding: utf-8 -*-
"""Find the four round buttons inside mz-bar.png precisely, so the transparent
hit areas in table.html land exactly on his own drawn buttons."""
import numpy as np
from PIL import Image

P = r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-bar.png"
im = Image.open(P).convert("RGBA")
a = np.asarray(im).astype(np.float32)
H, W = a.shape[:2]
lum = a[..., :3].mean(axis=2)
al = a[..., 3] / 255.0
lum = lum * al
# column profile on the right half, where the buttons live
half = lum[:, W // 2:]
prof = half.mean(axis=0)
thr = (prof.max() + prof.min()) / 2.0
band = prof > thr
groups = []
s = None
for i, v in enumerate(band):
    if v and s is None:
        s = i
    elif not v and s is not None:
        groups.append((s, i - 1))
        s = None
if s is not None:
    groups.append((s, len(band) - 1))
groups = [g for g in groups if g[1] - g[0] > W // 40]
print("W,H", W, H, "thr", round(float(thr), 1))
for g in groups:
    x0 = g[0] + W // 2
    x1 = g[1] + W // 2
    print("btn x %d..%d  -> left %.2f%%  width %.2f%%  centre %.2f%%"
          % (x0, x1, 100 * x0 / W, 100 * (x1 - x0 + 1) / W, 100 * (x0 + x1 + 1) / 2 / W))

# the input pill: leftmost bright run on the left half
lp = lum[:, : W // 2].mean(axis=0)
lt = (lp.max() + lp.min()) / 2.0
xs = np.where(lp > lt)[0]
print("pill-ish columns", xs.min(), xs.max(), "-> left %.2f%% right %.2f%%" % (100 * xs.min() / W, 100 * xs.max() / W))
# and its vertical extent at x = 0.1W
col = lum[:, int(0.10 * W)] > lt
ys = np.where(col)[0]
if len(ys):
    print("pill rows", ys.min(), ys.max(), "-> top %.2f%% height %.2f%%"
          % (100 * ys.min() / H, 100 * (ys.max() - ys.min() + 1) / H))
# buttons vertical extent
col = lum[:, int(0.63 * W)] > thr
ys = np.where(col)[0]
if len(ys):
    print("btn rows", ys.min(), ys.max(), "-> top %.2f%% height %.2f%%"
          % (100 * ys.min() / H, 100 * (ys.max() - ys.min() + 1) / H))
