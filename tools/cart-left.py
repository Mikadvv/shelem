# -*- coding: utf-8 -*-
"""Where exactly is the gold on the left end of his cartouche layer?"""
import numpy as np
from PIL import Image

im = Image.open("D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\bid-cart.png").convert("RGBA")
a = np.asarray(im).astype(np.float32)
h, w = a.shape[:2]
rgb, al = a[..., :3], a[..., 3]
lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
gold = (al > 180) & (lum > 80)
print("layer %dx%d" % (w, h))
print("col: first/last opaque, gold count")
for x in range(0, w, 4):
    col = al[:, x] > 16
    ys = np.nonzero(col)[0]
    g = int(gold[:, x].sum())
    band = "".join("#" if gold[y, x] else ("o" if col[y] else ".") for y in range(0, h, 6))
    rng = "%3d..%3d" % (ys.min(), ys.max()) if ys.size else "  --  "
    print("x=%3d  %s  gold=%3d  %s" % (x, rng, g, band))
ys, xs = np.nonzero(gold)
print("all gold bbox", xs.min(), ys.min(), xs.max(), ys.max())

crop = im.crop((0, 0, 90, h)).resize((90 * 5, h * 5), Image.NEAREST)
bg = Image.new("RGB", (crop.width, crop.height), (24, 72, 52))
bg.paste(crop, (0, 0), crop)
bg.save("D:\\shelem\\.psd-new\\cart-left.png")
print("-> D:\\shelem\\.psd-new\\cart-left.png")