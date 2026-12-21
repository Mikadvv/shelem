# -*- coding: utf-8 -*-
"""Erase the quick lens' baked «۱۰۰» — final approach.

The lens is a circle: a gold-brown rim with a flat dark interior that carries the
gold «۱۰۰».  Separating the two is easy if the ring is defined as *ring-coloured
pixels that are surrounded by ring colour* (morphological opening/orosion of a
generous gold mask).  The glyph is thinner and lighter, so it never qualifies.

Steps
  1. ring = strongly gold-brown pixels that stay gold-brown when the mask is
     eroded by 8 px  -> the solid band only, never the glyph.
  2. glyph ink = bright pixels inside the circle that are NOT next to the ring
     (8 px of clearance), which removes the ring's antialiasing halo too.
  3. the removed area is filled with the interior's own median colour, which is
     flat to within +-3 levels, so nothing shows.
Ring pixels are never written.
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

CY, CX, RAD = 1241.0, 208.0, 100.0          # the lens' own frame (ref coords)
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx
rr = np.hypot(ry - CY, rx - CX)


def dilate(mask, k):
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


def erode(mask, k):
    return ~dilate(~mask, k)


goldish = (img[..., 0] > 150) & (img[..., 1] > 110) & (img[..., 0] - img[..., 2] > 60)
inlens = rr < RAD
ring = erode(goldish & inlens, 8) & inlens
print("ring px %d  radius extent %.1f..%.1f" % (int(ring.sum()), rr[ring].min(), rr[ring].max()))
ring_near = dilate(ring, 8)
ink = (lum > 85) & inlens & ~ring_near
ys, xs = np.where(ink)
print("glyph ink %d px  ref x %d..%d y %d..%d  radius %.1f..%.1f" %
      (int(ink.sum()), xs.min() + BX0, xs.max() + BX0, ys.min() + BY0, ys.max() + BY0,
       rr[ink].min(), rr[ink].max()))
gm = dilate(ink, 3)
print("fill mask %d px, frozen ring %d px, overlap 0? %s" %
      (int(gm.sum()), int(ring.sum()), not (gm & ring).any()))

# the interior's own flat colour, sampled well away from both glyph and ring
interior = inlens & ~gm & ~dilate(ring, 3)
fill = np.median(img[interior], axis=0)
print("fill colour", fill.round(1), "sampled from", int(interior.sum()),
      "px; interior lum p10/p50/p90 %.1f/%.1f/%.1f" %
      tuple(np.percentile(lum[interior], [10, 50, 90])))
img[gm] = fill

qy0, qy1 = 1140 - BY0, 1345 - BY0
qx0, qx1 = 100 - BX0, 330 - BX0
oa = src[BY0 + qy0:BY0 + qy1, BX0 + qx0:BX0 + qx1].astype(np.uint8)
ca = np.clip(img[qy0:qy1, qx0:qx1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.NEAREST) \
    .save(OUT + "quick-final.png")
print("wrote quick-final.png")
print("bright px left in lens (excluding ring): %d" %
      int(((lum > 85) & inlens & ~ring_near & ~gm).sum()))
np.save(OUT + "quick-mask.npy", gm)
