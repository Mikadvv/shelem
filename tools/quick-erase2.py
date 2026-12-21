# -*- coding: utf-8 -*-
"""Erase the quick lens' baked «۱۰۰» (final).

Measured geometry (ref px): lens circle spans x ~112..305, y ~1165..1320; its rim
is a thin bright annulus; the glyph «۱۰۰» sits at x 133..222, y 1225..1270 inside
a flat dark interior (lum ~39).

The rim and the glyph are both bright, but the rim is a THIN ring: it disappears
under a 12 px erosion while the glyph, which is ~10 px thick in its strokes,
does not.  So `ring = erode(bright, 12) grown back` identifies the annulus
exactly, and the glyph is everything else bright inside the circle.  The glyph is
then replaced with the interior's own median colour; no rim pixel is written.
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


def shift(mask, dy, dx):
    s = np.roll(np.roll(mask, dy, 0), dx, 1)
    if dy > 0:
        s[:dy] = False
    elif dy < 0:
        s[dy:] = False
    if dx > 0:
        s[:, :dx] = False
    elif dx < 0:
        s[:, dx:] = False
    return s


def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= shift(mask, dy, dx)
    return m


def erode(mask, k):
    return ~dilate(~mask, k)


yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx
CY, CX, RAD = 1242.0, 208.0, 103.0
rr = np.hypot(ry - CY, rx - CX)
inlens = rr < RAD

bright = lum > 136
ring_core = erode(bright & inlens, 12) & inlens
print("ring core px %d  radius %.1f..%.1f  (rows %d..%d of the glyph should be absent)"
      % (int(ring_core.sum()), rr[ring_core].min(), rr[ring_core].max(),
         int(np.where(ring_core.any(1))[0].min()), int(np.where(ring_core.any(1))[0].max())))
# keep only the annulus: the ring's connected shape, grown back to its true width
ring = dilate(ring_core, 14) & inlens
ring &= dilate(bright & inlens, 3)          # only where there is actually ink
print("ring px %d" % int(ring.sum()))
# glyph: bright ink inside the circle, not the ring, within the glyph's own band
gb = np.zeros((bh, bw), bool)
gb[1220 - BY0:1276 - BY0 + 1, 126 - BX0:230 - BX0 + 1] = True
ink = bright & inlens & gb & ~ring
ys, xs = np.where(ink)
print("glyph ink %d px  ref x %d..%d y %d..%d" %
      (int(ink.sum()), xs.min() + BX0, xs.max() + BX0, ys.min() + BY0, ys.max() + BY0))
ink = dilate(ink, 3) & gb
print("glyph mask px %d  (ring untouched: %s)" % (int(ink.sum()), not (ink & ring_core).any()))

interior = inlens & ~ink & ~dilate(ring_core, 6)
fill = np.median(img[interior], axis=0)
print("fill colour", fill.round(1), "from %d px; interior lum p10/p50/p90 %.1f/%.1f/%.1f" %
      (int(interior.sum()), *np.percentile(lum[interior], [10, 50, 90])))
img[ink] = fill
print("bright px left inside the band: %d" %
      int(((lum > 136) & gb & inlens & ~ring).sum()))

qy0, qy1 = 1140 - BY0, 1345 - BY0
qx0, qx1 = 100 - BX0, 330 - BX0
oa = src[BY0 + qy0:BY0 + qy1, BX0 + qx0:BX0 + qx1].astype(np.uint8)
ca = np.clip(img[qy0:qy1, qx0:qx1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.NEAREST) \
    .save(OUT + "quick-final.png")
print("wrote quick-final.png")
if "--save" in __import__("sys").argv:
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(OUT + "body-quick.png")
    print("wrote body-quick.png (frame only, no alpha)")
