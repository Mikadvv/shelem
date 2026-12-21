# -*- coding: utf-8 -*-
"""Measure the quick plate's baked «۱۰۰» so it can be cleared cleanly."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
# quick plate = ref x 114..270, y 1162..1320  (see bid-geo.json)
Y0, Y1, X0, X1 = 1162, 1320, 114, 270
b = src[Y0:Y1 + 1, X0:X1 + 1]
lum = b.mean(axis=2)
gold = (b[..., 0] > 145) & (b[..., 1] > 105) & (b[..., 2] < 150) & (b[..., 0] - b[..., 2] > 50)
ys, xs = np.where(gold)
print("box size", b.shape[1], b.shape[0])
print("gold bbox local x %d..%d y %d..%d" % (xs.min(), xs.max(), ys.min(), ys.max()))
print("plate px", int(gold.sum()))

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

# glyph = gold pixels strictly inside the plate (away from the ring)
cy, cx = (ys.min() + ys.max()) / 2, (xs.min() + xs.max()) / 2
ring = np.hypot(ys - cy, xs - cx)
print("gold radial extent %.1f..%.1f" % (ring.min(), ring.max()))
inner = gold.copy()
yy, xx = np.mgrid[0:b.shape[0], 0:b.shape[1]]
rad = np.hypot(yy - cy, xx - cx)
# the ring itself is the outermost gold band; glyph sits well inside it
rmax = ring.max()
gl = gold & (rad < rmax - 14)
gy, gx = np.where(gl)
if len(gy):
    print("GLYPH local x %d..%d y %d..%d px=%d  (%dx%d)" %
          (gx.min(), gx.max(), gy.min(), gy.max(), int(gl.sum()),
           gx.max() - gx.min() + 1, gy.max() - gy.min() + 1))
    core = b[gl]
    print("glyph colour mean", core.mean(axis=0).round(1), "max", core.max(axis=0))
    print("glyph colour p90", np.percentile(core, 90, axis=0).round(1))
# what is the plate field (non-gold) inside the ring?
field = (~gold) & (rad < rmax - 6)
print("field colour median", np.median(b[field], axis=0).round(1), "px", int(field.sum()))
dark = field & (lum < 120)
print("dark field median", np.median(b[dark], axis=0).round(1) if dark.any() else None)
print("field lum percentiles", np.percentile(lum[field], [5, 25, 50, 75, 95]).round(1))
