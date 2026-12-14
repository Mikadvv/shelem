# -*- coding: utf-8 -*-
"""Compose the new profile card-frame layers of پروفایل.psd and measure their
structure, so the frame can be re-used as a CSS 9-slice skin for the live profile.

usage: python tools/psd-frame.py
out:   docs/screens/plate-src.png   (composed frame, transparent, debug ground)
       docs/screens/plate-mask.png  (alpha runs summary image)
"""
import sys, os
import numpy as np
from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
SCR = r"D:\shelem\docs\screens"
CANVAS = (0, 0, 864, 1152)
ORDER = ["Layer 28", "Layer 27", "Layer 26"]   # bottom -> top (PSD panel lists 1 at top)


def canvas_rgba(layer):
    im = layer.composite(viewport=CANVAS)
    return np.array(im.convert("RGBA")).astype(np.float32) / 255.0


def over(top, bot):
    ao = top[..., 3:4]
    co = bot[..., 3:4]
    oa = ao + co * (1.0 - ao)
    rgb = top[..., :3] * ao + bot[..., :3] * co * (1.0 - ao)
    rgb = np.divide(rgb, np.maximum(oa, 1e-6))
    return np.concatenate([rgb, oa], axis=-1)


def save_rgba(arr, path):
    a = np.clip(arr, 0, 1)
    a[a[..., 3] < 0.004] = 0.0
    Image.fromarray((np.rint(a * 255)).astype(np.uint8), "RGBA").save(path)
    return os.path.getsize(path)


def runs(mask):
    """[(start,end,n)] of consecutive True in a 1-D bool array."""
    out, s = [], None
    for i, v in enumerate(mask):
        if v and s is None:
            s = i
        elif not v and s is not None:
            out.append((s, i - 1)); s = None
    if s is not None:
        out.append((s, len(mask) - 1))
    return out


psd = PSDImage.open(PSD)
byname = {}
def walk(ls):
    for l in ls:
        byname[l.name] = l
        if l.is_group():
            walk(l)
walk(psd)

print("layers:", len(byname))
acc = None
for nm in ORDER:
    l = byname[nm]
    a = canvas_rgba(l)
    m = a[..., 3] > 0.02
    ys, xs = np.where(m)
    print("%-9s bbox x%d..%d y%d..%d  px=%d" % (
        nm, xs.min(), xs.max(), ys.min(), ys.max(), m.sum()))
    acc = a if acc is None else over(a, acc)

m = acc[..., 3] > 0.02
ys, xs = np.where(m)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
print("composed  bbox x%d..%d y%d..%d  (%dx%d)" % (x0, x1, y0, y1, x1 - x0 + 1, y1 - y0 + 1))
print("size bytes:", save_rgba(acc, os.path.join(SCR, "plate-src.png")))

A = acc[..., 3]
# --- vertical structure through a plain column near the middle-left
for c in (120, 300, 430, 700):
    r = runs(A[:, c] > 0.35)
    print("col %3d runs:" % c, [(int(a), int(b)) for a, b in r][:8])
# --- horizontal structure through a plain row low in the card
for rw in (620, 700, 800, 900, 1000, 1040):
    r = runs(A[rw, :] > 0.35)
    print("row %4d runs:" % rw, [(int(a), int(b)) for a, b in r][:8])

# --- right-edge truncation check: per-column alpha count for the last 40 cols
print("tail cols (col: lopix hi-pix):")
tail = []
for c in range(824, 864):
    n = int((A[:, c] > 0.35).sum())
    n2 = int((A[:, c] > 0.02).sum())
    tail.append("%d:%d/%d" % (c, n, n2))
print("  " + " ".join(tail))

# --- debug sheet: frame at 0.55 + right-edge zoom x2 + top-right zoom x2
fr = acc[int(y0):int(y1) + 1, int(x0):int(x1) + 1]
h, w = fr.shape[:2]
def on_check(img, tile=14):
    hh, ww = img.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    ck = (((yy // tile) + (xx // tile)) % 2).astype(np.float32)
    g = 0.20 + 0.16 * ck
    bg = np.dstack([g, g, g])
    a = img[..., 3:4]
    return np.concatenate([img[..., :3] * a + bg * (1 - a), np.ones_like(a)], axis=-1)

full = on_check(fr)
s = 0.55
small = np.array(Image.fromarray((np.clip(full, 0, 1) * 255).astype(np.uint8), "RGBA")
                 .resize((int(w * s), int(h * s)), Image.LANCZOS))
right = fr[:, max(0, w - 90):]
r2 = on_check(right)
r2 = np.array(Image.fromarray((np.clip(r2, 0, 1) * 255).astype(np.uint8), "RGBA")
              .resize((right.shape[1] * 2, h * 2), Image.LANCZOS))
SW = max(small.shape[1], r2.shape[1])
sheet = np.ones((small.shape[0] + r2.shape[0] + 12, SW + 8, 4), np.float32)
sheet[..., :3] = 0.06
sheet[4:4 + small.shape[0], 4:4 + small.shape[1]] = small
sheet[small.shape[0] + 8:, 4:4 + r2.shape[1]] = r2
Image.fromarray((sheet * 255).astype(np.uint8), "RGBA").save(os.path.join(SCR, "plate-mask.png"))
print("debug sheet:", small.shape, r2.shape)
print("checker-ground crops written")
