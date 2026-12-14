# -*- coding: utf-8 -*-
import os
from PIL import Image
D = "D:\\shelem\\docs\\screens\\reference"
for name in ("03-auction-150.png", "04-auction-110.png"):
    img = Image.open(os.path.join(D, name)).convert("RGB")
    print(name, img.size)
    # brightness profile down centre column x=540
    px = img.load()
    W, H = img.size
    prev = None
    for y in range(0, H, 10):
        c = px[540, y]
        b = sum(c) // 3
        lvl = b // 32
        if lvl != prev:
            print("  y=%4d  %s  mean=%d" % (y, c, b))
            prev = lvl
    print()
