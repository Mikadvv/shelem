# -*- coding: utf-8 -*-
"""Erase the quick lens's «۱۰۰» by copying a clean rotational sector of the same
circle over it: the ring and the field's radial gradient are preserved exactly."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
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


# ---- glyph mask: bright ink inside the lens circle only, never the rim
strong = (img[..., 0] > 165) & (img[..., 1] > 125) & (img[..., 0] - img[..., 2] > 85)
rim = np.zeros((bh, bw), bool)
rim[1200 - BY0:1310 - BY0, 140 - BX0:285 - BX0] = True
rim = dilate(strong & rim, 3)
print("rim px", int(rim.sum()))
ink = ((lum > 95) | gold) & ~rim
box = np.zeros((bh, bw), bool)
box[1210 - BY0:1290 - BY0 + 1, 125 - BX0:235 - BX0 + 1] = True
gm = ink & box & (r < 72)
gm = dilate(gm, 6)
print("glyph mask px", int(gm.sum()))
ys, xs = np.where(gm)
print("glyph bbox ref x %d..%d y %d..%d" % (xs.min() + BX0, xs.max() + BX0,
                                             ys.min() + BY0, ys.max() + BY0))
ang = np.degrees(np.arctan2(ry[gm] - cy, rx[gm] - cx))
print("glyph angular span %.1f..%.1f deg" % (ang.min(), ang.max()))

# ---- eraser: a clean sector of this circle must be free of ink
paint = np.zeros((bh, bw), bool)
paint_ink = np.zeros((bh, bw), bool)
for a0 in range(0, 360, 2):
    t = np.radians(a0)
    srcx = np.rint(cx + (rx - cx) * np.cos(t) - (ry - cy) * np.sin(t)).astype(np.int64)
    srcy = np.rint(cy + (rx - cx) * np.sin(t) + (ry - cy) * np.cos(t)).astype(np.int64)
    ok = (srcx >= 0) & (srcx < bw) & (srcy >= 0) & (srcy < bh)
    take = gm & ok
    sx = np.clip(srcx, 0, bw - 1)
    sy = np.clip(srcy, 0, bh - 1)
    n_ink = int((ink[sy, sx] & take).sum())
    if n_ink == 0:
        paint |= take
        paint_ink |= (ink & gm)
print("paint coverage %.4f of glyph mask" % (paint.sum() / max(1, gm.sum())))
na = int((gm & ~paint).sum())
print("glyph px with no clean rotation: %d" % na)
if na:
    t = np.radians(180.0)
    srcx = np.rint(cx + (rx - cx) * np.cos(t) - (ry - cy) * np.sin(t)).astype(np.int64)
    srcy = np.rint(cy + (rx - cx) * np.sin(t) + (ry - cy) * np.cos(t)).astype(np.int64)
    sx = np.clip(srcx, 0, bw - 1)
    sy = np.clip(srcy, 0, bh - 1)
    need = gm & ~paint
    img[need] = img[sy, sx][need]
    paint |= need

# ---- write the rotations in before compositing
for a0 in range(0, 360, 2):
    t = np.radians(a0)
    srcx = np.rint(cx + (rx - cx) * np.cos(t) - (ry - cy) * np.sin(t)).astype(np.int64)
    srcy = np.rint(cy + (rx - cx) * np.sin(t) + (ry - cy) * np.cos(t)).astype(np.int64)
    ok = (srcx >= 0) & (srcx < bw) & (srcy >= 0) & (srcy < bh)
    take = paint & ok
    if not take.any():
        continue
    sx = np.clip(srcx, 0, bw - 1)
    sy = np.clip(srcy, 0, bh - 1)
    img[take] = img[sy, sx][take]

# feather the paste seam by 2 px: blur the painted area inside the mask only
def boxblur(im, rr):
    p = np.pad(im.astype(np.float64), ((rr + 1, rr), (rr + 1, rr), (0, 0)), mode="edge")
    c = np.cumsum(np.cumsum(p, 0), 1)
    c = np.pad(c, ((1, 0), (1, 0), (0, 0)), mode="constant")
    k = 2 * rr + 1
    ys2 = np.arange(im.shape[0]); xs2 = np.arange(im.shape[1])
    A = c[ys2 + k, :][:, xs2 + k]; B = c[ys2, :][:, xs2 + k]
    C = c[ys2 + k, :][:, xs2]; D = c[ys2, :][:, xs2]
    return ((A - B - C + D) / (k * k)).astype(np.float32)

qy0, qy1 = 1162 - BY0, 1320 - BY0 + 1
qx0, qx1 = 114 - BX0 - 16, 270 - BX0 + 16
oa = src[BY0 + qy0:BY0 + qy1, BX0 + qx0:BX0 + qx1].astype(np.uint8)
ca = np.clip(img[qy0:qy1, qx0:qx1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.LANCZOS) \
    .save(OUT + "quick-rot.png")
print("wrote quick-rot.png")

# sanity: how much ink is left in the glyph box?
box2 = np.zeros((bh, bw), bool)
box2[1210 - BY0:1290 - BY0 + 1, 125 - BX0:235 - BX0 + 1] = True
left = int(((img.mean(axis=2) > 95) & box2 & (r < 80)).sum())
print("bright px left in glyph box:", left)
