# -*- coding: utf-8 -*-
"""Contact-sheet the ui-t bid pieces on a checkerboard at 2x, with sizes."""
import os
import numpy as np
from PIL import Image, ImageDraw

D = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
NAMES = ["bid-head", "bid-cart", "bid-book", "bid-books", "bid-minus", "bid-plus",
         "bid-shlem", "bid-pass", "bid-ok"]

def checker(w, h, s=6):
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.where(((yy // s + xx // s) % 2)[..., None], 70, 120).astype(np.uint8)
    return Image.fromarray(np.repeat(a, 3, 2))

tiles = []
for n in NAMES:
    p = os.path.join(D, n + ".png")
    im = Image.open(p).convert("RGBA")
    bg = checker(im.width, im.height)
    bg.paste(im, (0, 0), im)
    k = 2 if im.width > 400 else 4
    tiles.append(("%s  %dx%d" % (n, im.width, im.height),
                  bg.resize((im.width * k, im.height * k), Image.NEAREST)))

W = max(t[1].width for t in tiles) + 10
H = sum(t[1].height for t in tiles) + 20 * len(tiles)
sheet = Image.new("RGB", (W, H), (250, 250, 250))
d = ImageDraw.Draw(sheet)
y = 0
for k, t in tiles:
    d.text((4, y + 3), k, fill=(0, 0, 0))
    sheet.paste(t, (0, y + 16))
    y += t.height + 20
sheet.save("D:\\shelem\\.psd-new\\bid-zoom.png")
print("->", sheet.size)
