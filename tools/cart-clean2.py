# -*- coding: utf-8 -*-
"""Remove the last traces of the baked «۱۵۰» from the bid cartouche.

tools/bid-buttons.py already dropped the number's gold faces, but the glyph
*shadows* (a hair darker than the plate) survived and read as pale blobs once
the plate is stretched to its slot width.  The plate interior between the two
gold ornaments is flat, so: take its median colour, mask every interior pixel
that differs from it by more than a hair, and relax the masked area from that
boundary.  Alpha (his cut-out) is never touched.
"""
import os
import numpy as np
from PIL import Image

SRC = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\bs-cart.png"
PROOF = "D:\\shelem\\.psd-new\\bs-cart-zoom.png"

im = Image.open(SRC).convert("RGBA")
a = np.asarray(im).astype(np.float32)
h, w = a.shape[:2]
al = a[..., 3]
rgb = a[..., :3]
lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]

# interior between the two gold ornaments (they own x < 40 and x > w - 40)
x0, x1 = 40, w - 40
y0, y1 = 4, h - 4
print("fill rect", (x0, y0, x1, y1))

rect = np.zeros((h, w), bool)
rect[y0:y1, x0:x1] = True

plate = np.median(a[rect & (al > 200)][:, :3], 0)
print("plate colour", plate.round(1))
dist = np.linalg.norm(rgb - plate, None, 2)
mask = rect & (al > 16) & (dist > 4.0)
print("masked %d px of rect %d" % (int(mask.sum()), int(rect.sum())))

box = (slice(y0, y1), slice(x0, x1))
g = mask[box]
f = rgb[box].astype(np.float64)
f[g] = plate
for _ in range(6000):
    nb = (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1)) * .25
    f[g] = nb[g]
rgb[box] = f.clip(0, 255)

out = np.dstack([rgb, al]).clip(0, 255).astype(np.uint8)
# clip the transparent padding so the plate sits tight in its slot
ys2, xs2 = np.nonzero(al > 16)
out = out[ys2.min():ys2.max() + 1, xs2.min():xs2.max() + 1]
Image.fromarray(out, "RGBA").save(SRC)
print("wrote", SRC, out.shape[1], "x", out.shape[0])

# proof: the plate at its slot aspect (26.4% x 18.6% of a 401 px sheet box)
tile = Image.fromarray(out, "RGBA").resize((401 * 264 // 1000, 314 * 186 // 1000), Image.LANCZOS)
bg = Image.new("RGB", (tile.width + 40, tile.height + 40), (24, 72, 52))
bg.paste(tile, (20, 20), tile)
bg.resize((bg.width * 3, bg.height * 3), Image.NEAREST).save(PROOF)
print("proof ->", PROOF)