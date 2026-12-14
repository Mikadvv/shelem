# -*- coding: utf-8 -*-
"""Contact sheet of the four cleaned bid layers, enlarged, on a mid-grey field."""
import os
from PIL import Image, ImageDraw

A = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
names = ["bid-book.png", "bid-minus.png", "bid-cart.png", "bid-plus.png", "bid-shlem.png",
         "bid-pass.png", "bid-ok.png"]
imgs = [(n, Image.open(os.path.join(A, n)).convert("RGBA")) for n in names]
scan = 2
pad = 16
rows = []
W = max(i.width for _, i in imgs) * scan + pad * 2
total_h = sum(i.height * scan + pad * 2 + 18 for _, i in imgs)
out = Image.new("RGB", (W, total_h), (110, 110, 110))
d = ImageDraw.Draw(out)
y = 0
for n, im in imgs:
    w = im.width * scan
    h = im.height * scan
    tile = Image.new("RGBA", (w, h), (110, 110, 110, 255))
    tile.alpha_composite(im.resize((w, h), Image.NEAREST), (0, 0))
    out.paste(tile.convert("RGB"), (pad, y))
    d.text((pad, y + h + 2), "%s  %dx%d" % (n, im.width, im.height), fill=(255, 255, 255))
    y += h + pad * 2 + 18
out.save("D:\\shelem\\.psd-new\\bid-layers.png")
print(out.size)