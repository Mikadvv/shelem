# -*- coding: utf-8 -*-
"""bid-body.png with a 5 % coordinate grid, to read the rects off it."""
import numpy as np
from PIL import Image, ImageDraw

P = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\bid-body.png"
im = Image.open(P).convert("RGBA")
bg = Image.new("RGB", im.size, (250, 250, 250))
bg.paste(im, (0, 0), im)
d = ImageDraw.Draw(bg)
W, H = im.size
for i in range(1, 20):
    x = int(W * i / 20)
    d.line([(x, 0), (x, H)], fill=(255, 0, 255) if i % 2 else (0, 200, 255), width=1)
    d.text((x + 2, 2), str(i * 5), fill=(255, 0, 255))
for j in range(1, 20):
    y = int(H * j / 20)
    d.line([(0, y), (W, y)], fill=(255, 0, 255) if j % 2 else (0, 200, 255), width=1)
    d.text((2, y + 2), str(j * 5), fill=(255, 0, 255))
bg.resize((W * 2, H * 2), Image.NEAREST).save("D:\\shelem\\.psd-new\\bid-body-grid.png")
print("bid-body", im.size, "->", "D:\\shelem\\.psd-new\\bid-body-grid.png")
