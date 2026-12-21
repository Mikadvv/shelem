# -*- coding: utf-8 -*-
"""Candidate erasers for the quick lens glyph, side by side, zoomed, so the
invisible one can be picked."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
img = src[BY0:1601, BX0:1040].copy()
bh, bw, _ = img.shape
lum = img.mean(axis=2)
gold = (img[..., 0] > 145) & (img[..., 1] > 105) & (img[..., 2] < 150) & (img[..., 0] - img[..., 2] > 50)
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx
cy, cx = 1240.63, 210.30
r = np.hypot(ry - cy, rx - cx)


def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m


def boxblur(im, rr):
    p = np.pad(im.astype(np.float64), ((rr + 1, rr), (rr + 1, rr), (0, 0)), mode="edge")
    c = np.cumsum(np.cumsum(p, 0), 1)
    c = np.pad(c, ((1, 0), (1, 0), (0, 0)), mode="constant")
    k = 2 * rr + 1
    ys2 = np.arange(im.shape[0]); xs2 = np.arange(im.shape[1])
    A = c[ys2 + k, :][:, xs2 + k]; B = c[ys2, :][:, xs2 + k]
    C = c[ys2 + k, :][:, xs2]; D = c[ys2, :][:, xs2]
    return ((A - B - C + D) / (k * k)).astype(np.float32)


# glyph ink: bright or gold inside the deep interior, in the glyph's box
ink = (lum > 92) | gold
box = np.zeros((bh, bw), bool)
box[1205 - BY0:1295 - BY0 + 1, 125 - BX0:240 - BX0 + 1] = True
gm = ink & box & (r < 56)
gm = dilate(gm, 5)
ys, xs = np.where(gm)
print("glyph mask %d px, ref x %d..%d y %d..%d" %
      (int(gm.sum()), xs.min() + BX0, xs.max() + BX0, ys.min() + BY0, ys.max() + BY0))
print("angular span %.1f..%.1f" %
      (np.degrees(np.arctan2(ry[gm] - cy, rx[gm] - cx)).min(),
       np.degrees(np.arctan2(ry[gm] - cy, rx[gm] - cx)).max()))

cands = {}

# A: vertical interpolation between the nearest clean pixels above/below
def vert(im, m):
    out = im.copy()
    h, w, _ = im.shape
    for x in range(w):
        col = m[:, x]
        y = 0
        while y < h:
            if not col[y]:
                y += 1
                continue
            s = y
            while y < h and col[y]:
                y += 1
            e = y - 1
            a = out[s - 1, x] if s > 0 else out[min(h - 1, e + 1), x]
            b = out[e + 1, x] if e < h - 1 else a
            for k in range(e - s + 1):
                t = (k + 1) / (e - s + 2)
                out[s + k, x] = a * (1 - t) + b * t
    return out
cands["A-vert"] = vert(img, gm)

# B: rotation copy (clean sector of the same circle)
ang = np.degrees(np.arctan2(ry[gm] - cy, rx[gm] - cx))
print("glyph angles", np.percentile(ang, [0, 10, 50, 90, 100]).round(1))
acc = img.copy(); done = np.zeros((bh, bw), bool); cov = np.zeros((bh, bw), bool)
for a0 in np.arange(0, 360, 1.0):
    t = np.radians(a0)
    sx = np.rint(cx + (rx - cx) * np.cos(t) - (ry - cy) * np.sin(t)).astype(np.int64)
    sy = np.rint(cy + (rx - cx) * np.sin(t) + (ry - cy) * np.cos(t)).astype(np.int64)
    ok = (sx >= 0) & (sx < bw) & (sy >= 0) & (sy < bh)
    take = gm & ok & ~done
    if not take.any():
        continue
    six = np.clip(sx, 0, bw - 1); siy = np.clip(sy, 0, bh - 1)
    if int((ink[siy, six] & take).sum()) > 0:
        continue
    acc[take] = img[siy, six][take]
    done |= take
print("rotation coverage %.3f" % (done.sum() / max(1, gm.sum())))
if (~done & gm).any():
    need = gm & ~done
    keep = img[(r < 56) & ~gm]
    acc[need] = np.median(keep, axis=0)
cands["B-rot"] = acc

# C: flat fill with the circle's own median interior colour
flat = img.copy()
keep = img[(r < 52) & ~gm]
flat[gm] = np.median(keep, axis=0)
cands["C-flat"] = flat

# --- contact sheet: original + candidates, tightly cropped and zoomed
cy0, cy1 = 1180 - BY0, 1305 - BY0
cx0, cx1 = 120 - BX0, 300 - BX0
tiles = [img[cy0:cy1, cx0:cx1].astype(np.uint8)]
for k in ["A-vert", "B-rot", "C-flat"]:
    tiles.append(np.clip(cands[k][cy0:cy1, cx0:cx1], 0, 255).astype(np.uint8))
gap = np.full((tiles[0].shape[0], 6, 3), 255, np.uint8)
row = np.concatenate([t for pair in zip(tiles, [gap] * len(tiles)) for t in pair][:-1], axis=1)
Image.fromarray(row).resize((row.shape[1] * 4, row.shape[0] * 4), Image.NEAREST) \
    .save(OUT + "quick-cands.png")
print("wrote quick-cands.png  (orig | A-vert | B-rot | C-flat)  tile %dx%d" %
      (tiles[0].shape[1], tiles[0].shape[0]))
