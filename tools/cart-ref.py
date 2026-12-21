# -*- coding: utf-8 -*-
"""Reference auction screenshot: the cartouche in context + the whole screen."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
OUT = "D:\\shelem\\.psd-new\\"
im = Image.open(REF).convert("RGB")
print("reference", im.size)
w0 = im.resize((im.width // 3, im.height // 3), Image.LANCZOS)
w0.save(OUT + "ref-auction-third.png")
print("-> ref-auction-third.png", w0.size)

a = np.asarray(im).astype(np.uint8)
x0, x1, y0, y1 = 400, 760, 1140, 1360
c = a[y0:y1, x0:x1]
Image.fromarray(c).resize((c.shape[1] * 3, c.shape[0] * 3), Image.LANCZOS).save(OUT + "cart-ref3.png")
print("-> cart-ref3.png", c.shape)