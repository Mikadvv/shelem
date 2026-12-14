# -*- coding: utf-8 -*-
"""Build the app ground straight from the sheet: mark the sheet's flat
background, diffusion-fill everything the elements cover, and save the plate."""
import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-t\t-ground-sheet.jpg"

im = Image.open(SHEET).convert("RGB")
A0 = np.asarray(im).astype(np.float32)
H, W, _ = A0.shape
lum = A0.mean(axis=2)
sat = A0.max(axis=2) - A0.min(axis=2)
known = ((lum > 95) & (lum < 205) & (sat < 26))
print("sheet %dx%d  known background fraction = %.3f" % (W, H, known.mean()))


def box1(a, r, axis):
    if r < 1:
        return a
    n = a.shape[axis]
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r, r)
    b = np.pad(a, pad, mode="edge")
    c = np.cumsum(b, axis=axis)
    z = np.zeros_like(np.take(c, [0], axis=axis))
    c = np.concatenate([z, c], axis=axis)
    hi = np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=axis)
    lo = np.take(c, range(0, n), axis=axis)
    return (hi - lo) / (2.0 * r + 1)


def blur(a, r):
    a = box1(a, r, 0)
    a = box1(a, r, 1)
    a = box1(a, r, 0)
    a = box1(a, r, 1)
    return a


def downs(x, f, ismask=False):
    im2 = Image.fromarray((x * 255).astype(np.uint8) if ismask else np.clip(x, 0, 255).astype(np.uint8))
    im2 = im2.resize((max(1, x.shape[1] // f), max(1, x.shape[0] // f)), Image.BILINEAR)
    a = np.asarray(im2).astype(np.float32)
    return a / 255.0 if ismask else a


def ups(a, w, h):
    im2 = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    im2 = im2.resize((w, h), Image.BILINEAR)
    return np.asarray(im2).astype(np.float32)


cur = A0.copy()
mask = known.copy()
levels = [(16, 260), (8, 90), (4, 50), (2, 24), (1, 10)]
for f, iters in levels:
    if f == 1:
        img = cur; k = mask
    else:
        img = downs(cur, f); k = downs(mask.astype(np.float32), f, ismask=True) > 0.5
    r = max(1, int(2 * f / 2))
    for i in range(iters):
        b = blur(img, r)
        img = np.where(k[..., None], img, b)
    print("  level /%d holes=%.3f iters=%d" % (f, 1 - k.mean(), iters))
    if f == 1:
        cur = img
    else:
        cur = np.where(mask[..., None], cur, ups(img, W, H))

# gentle final smoothing of the filled zones only
sm = blur(cur, 3)
cur = np.where(mask[..., None], cur, sm)
cur = np.clip(cur, 0, 255)
Image.fromarray(cur.astype(np.uint8)).save(OUT, quality=92)
print("wrote", OUT)
print("plate mean rgb = (%0.1f, %0.1f, %0.1f)" % tuple(cur.reshape(-1, 3).mean(axis=0)))

# how well does the plate reproduce the sheet where the sheet IS background?
d = np.abs(cur - A0).mean(axis=2)
print("mean |plate - sheet| over background pixels = %.2f  (p95=%.2f)"
      % (d[known].mean(), np.percentile(d[known], 95)))

# --- the bottom chat strip: rows and colour -----------------------------
strip = A0[1250:1344, :, :].mean(axis=1)
print("\nbottom rows (y, mean rgb):")
for y in range(1260, 1344, 8):
    row = A0[y].mean(axis=0)
    print("  y=%4d rgb=(%5.1f,%5.1f,%5.1f)" % (y, row[0], row[1], row[2]))
col = A0[:, 60, :]
print("column x=60, y 1240..1344 step 6:")
for y in range(1240, 1344, 6):
    print("  y=%4d rgb=%s" % (y, tuple(int(v) for v in A0[y, 60])))
