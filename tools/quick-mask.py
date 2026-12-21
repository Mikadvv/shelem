# -*- coding: utf-8 -*-
"""Visualise the quick-lens interior mask against the real pixels."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
BX0, BY0 = 41, 946
bh, bw = 655, 999
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx
r_q = np.hypot(ry - 1241.5, rx - 211.5)
m = r_q < 78
sub = a[BY0:BY0 + bh, BX0:BX0 + bw]
ys, xs = np.where(m)
print("interior mask px", int(m.sum()),
      "ref x %d..%d y %d..%d" % (xs.min() + BX0, xs.max() + BX0, ys.min() + BY0, ys.max() + BY0))
# mean colour just inside vs just outside the mask boundary
ring_in = m & (r_q > 70)
ring_out = (~m) & (r_q < 86)
print("mean just inside  %.1f" % sub[ring_in].mean())
print("mean just outside %.1f" % sub[ring_out].mean())
print("mask edge lum spread inside: p5 %.1f p95 %.1f" %
      tuple(np.percentile(sub[ring_in].mean(axis=2), [5, 95])))
# overlay: green where the mask is
ov = sub.copy()
ov[m] = ov[m] * 0.45 + np.array([0, 160, 60]) * 0.55
Image.fromarray(np.clip(ov[BY0 and 0:0] if False else ov, 0, 255).astype(np.uint8)) \
    .crop((114 - BX0 - 30, 1162 - BY0 - 30, 270 - BX0 + 30, 1320 - BY0 + 30)) \
    .resize((int((186) * 3), int((218) * 3)), Image.LANCZOS) \
    .save(OUT + "quick-mask.png")
print("wrote quick-mask.png")
