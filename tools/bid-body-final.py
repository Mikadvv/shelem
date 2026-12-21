# -*- coding: utf-8 -*-
"""Publish bid-body.png with the quick-bid lens' «۱۰۰» erased.

Ground truth sampled from the reference (03-auction-150.png): the lens interior
is a perfectly flat RGB(48,39,32) — measured at (208,1200), (208,1285),
(160,1200), (160,1285), (120,1242), all identical.  The glyph is the only bright
ink inside the lens; the bright pixels at x>=256 belong to the neighbouring disc,
whose left edge is at x~255.

So the erase is a flat fill of the glyph's band, bounded to x<=244 (clear of the
neighbour) and to the lens interior, which is flat, hence invisible.
"""
import numpy as np
from PIL import Image

DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
OUT = "D:\\shelem\\.psd-new\\"
REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
BX0, BY0 = 41, 946
FIELD = np.array([48, 39, 32], np.float32)

cur = np.asarray(Image.open(DST + "\\bid-body.png")).copy()
print("current bid-body.png", cur.shape[1], "x", cur.shape[0], "rgba")
alpha = cur[..., 3].copy()

src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
img = src[BY0:1601, BX0:1040].copy()
bh, bw, _ = img.shape
lum = img.mean(axis=2)
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx

# glyph band: measured ink x 133..222, y 1225..1270; padded vertically, and kept
# clear of both the neighbour disc (left edge x~255) and the lens rim, whose
# innermost bright pixel sits at x~240 on this row
band = (rx >= 126) & (rx <= 232) & (ry >= 1210) & (ry <= 1286)
ink = band & (lum > 44)
print("ink px %d in band" % int(ink.sum()))
ys, xs = np.where(ink)
print("ink bbox ref x %d..%d y %d..%d" % (xs.min() + BX0, xs.max() + BX0,
                                          ys.min() + BY0, ys.max() + BY0))
# fill: the flat field colour, but keep any pixel that is not ink untouched
before = img[band].copy()
img[ink] = FIELD
after = img[band]
print("band fill: %d px changed; residual bright in band: %d" %
      (int((np.abs(before - after).sum(axis=-1) > 3).sum()),
       int((img.mean(axis=2)[band] > 60).sum())))
# verify the flat field: variance of the filled band must match the field's own
filled = (~ink) & band
print("band non-ink lum mean %.2f std %.2f (field target 39.7)" %
      (lum[filled].mean(), lum[filled].std()))

out = np.dstack([np.clip(img, 0, 255).astype(np.uint8), alpha])
Image.fromarray(out, "RGBA").save(DST + "\\bid-body.png")
print("wrote bid-body.png")

qy0, qy1 = 1155 - BY0, 1330 - BY0
qx0, qx1 = 105 - BX0, 315 - BX0
oa = src[BY0 + qy0:BY0 + qy1, BX0 + qx0:BX0 + qx1].astype(np.uint8)
ca = out[qy0:qy1, qx0:qx1, :3]
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.NEAREST) \
    .save(OUT + "quick-published.png")
print("wrote quick-published.png")
