# -*- coding: utf-8 -*-
"""2x2 labelled montage of the profile PSD's four candidate frame layers.

    python tools/frames-quad.py out.png [i0 i1 i2 i3]
"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
out = sys.argv[1]
idx = [int(v) for v in sys.argv[2:]] or [1, 2, 3, 4]

psd = PSDImage.open(PSD)
layers = list(psd)
CELL = (420, 330)
z = min(CELL[0] / 860, CELL[1] / 460)
sheet = Image.new("RGB", (CELL[0] * 2 + 12, CELL[1] * 2 + 12), (24, 24, 30))
for n, i in enumerate(idx):
    lay = layers[i]
    box = tuple(lay.bbox)
    a = np.array(lay.numpy(), np.float32)
    if a.max() > 2:
        a /= 255.0
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    ck = (((yy // 8) + (xx // 8)) % 2).astype(np.float32)
    bg = np.dstack([0.36 + 0.20 * ck] * 3)
    img = np.clip(a[..., :3] * a[..., 3:4] + bg * (1 - a[..., 3:4]), 0, 1) * 255
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    im = im.resize((max(1, round(w * z)), max(1, round(h * z))), Image.LANCZOS)
    tile = Image.new("RGB", CELL, (18, 18, 22))
    tile.paste(im, ((CELL[0] - im.width) // 2, (CELL[1] - im.height) // 2))
    d = ImageDraw.Draw(tile)
    d.text((8, 8), "i=%d %s %dx%d" % (i, lay.name, w, h), fill=(255, 240, 180))
    sheet.paste(tile, ((n % 2) * (CELL[0] + 12), (n // 2) * (CELL[1] + 12)))
sheet.save(out, optimize=True)
print(out, sheet.size)
