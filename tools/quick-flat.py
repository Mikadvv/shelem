# -*- coding: utf-8 -*-
"""Erase the quick lens's baked «۱۰۰» using grid-verified coordinates.

Lens (from quick-grid.png): outer circle ref x ~112..305, y ~1160..1325.
Glyph ink: x ~133..250, y ~1215..1265.  The lens interior is a flat dark field
(lum ~39) against gold ink (lum ~160), so the erase is a flat fill with the
interior's own median colour, written only inside the dilated glyph mask.
"""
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


def dilate(mask, k):
    """Dilation that CLIPS at the panel edge (np.roll would wrap around it)."""
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if not (dx or dy):
                continue
            s = np.roll(np.roll(mask, dy, 0), dx, 1)
            if dy > 0:
                s[:dy] = False
            elif dy < 0:
                s[dy:] = False
            if dx > 0:
                s[:, :dx] = False
            elif dx < 0:
                s[:, dx:] = False
            m |= s
    return m


def box(x0, x1, y0, y1):
    m = np.zeros((bh, bw), bool)
    m[(y0 - BY0):(y1 - BY0 + 1), (x0 - BX0):(x1 - BX0 + 1)] = True
    return m


def rim_mask():
    """The lens' gold ring (the curve the glyph must not touch), grown 2 px, and
    then only re-added OUTSIDE the glyph box, so the fill can never eat the ring
    yet is free to erase ink right up to the box edge."""
    m = gold & box(100, 330, 1150, 1335)
    d = dilate(m, 2)
    return m | (d & ~box(112, 244, 1176, 1300))


# glyph box from the bright-pixel census: ink occupies ref x 120..228, y 1187..1291
gb = box(112, 244, 1176, 1300)
rim = rim_mask()
print("rim %d px, overlaps the glyph box by %d" % (int(rim.sum()), int((rim & gb).sum())))
ink = (gold | (lum > 95)) & gb & ~rim
gm = dilate(ink, 4)
ys, xs = np.where(ink)
print("glyph ink %d px  ref x %d..%d y %d..%d" % (int(ink.sum()), xs.min() + BX0,
                                                  xs.max() + BX0, ys.min() + BY0, ys.max() + BY0))
print("mask after dilate %d px" % int(gm.sum()))
left = ((lum > 95) & box(112, 244, 1176, 1300) & ~gm & ~rim).sum()
print("bright px left un-erased in the glyph box: %d" % int(left))

# flat fill: the lens interior's own median (excluding glyph + rim)
interior = box(112, 244, 1176, 1300) & ~gm & ~rim
fill = np.median(img[interior], axis=0)
print("fill colour", fill.round(1), "from", int(interior.sum()), "px; interior lum p10/p50/p90 %.1f/%.1f/%.1f"
      % tuple(np.percentile(lum[interior], [10, 50, 90])))
img[gm] = fill

qy0, qy1 = 1140 - BY0, 1345 - BY0
qx0, qx1 = 100 - BX0, 330 - BX0
oa = src[BY0 + qy0:BY0 + qy1, BX0 + qx0:BX0 + qx1].astype(np.uint8)
ca = np.clip(img[qy0:qy1, qx0:qx1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.NEAREST) \
    .save(OUT + "quick-flat.png")
print("wrote quick-flat.png")
