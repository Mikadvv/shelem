# -*- coding: utf-8 -*-
"""Side-by-side: the cartouche region in shot 03 (value ۱۵۰) vs shot 04 (value ?).
Answers whether the cartouche ever carries a «شلم» tag."""
import numpy as np
from PIL import Image

OUT = "D:\\shelem\\.psd-new\\"
names = ["03-auction-150.png", "04-auction-110.png"]
tiles = []
for n in names:
    p = "D:\\shelem\\docs\\screens\\reference\\" + n
    a = np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
    # exactly the cartouche box from bid-geo.json: ref x 447..712, y 1176..1322
    c = a[1176 - 20:1322 + 21, 447 - 20:712 + 21]
    tiles.append(c)
    print(n, "crop", c.shape[1], c.shape[0])
gap = np.full((tiles[0].shape[0], 10, 3), 255, np.float32)
both = np.concatenate([tiles[0], gap, tiles[1]], axis=1)
Image.fromarray(np.clip(both, 0, 255).astype(np.uint8)) \
    .resize((both.shape[1] * 2, both.shape[0] * 2), Image.LANCZOS) \
    .save(OUT + "cart-cmp.png")
print("wrote cart-cmp.png  size", both.shape[1] * 2, both.shape[0] * 2)
