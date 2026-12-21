# -*- coding: utf-8 -*-
"""Montage: the profile PSD composite + a labelled grid of the big frame layers."""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
OUT = r"D:\shelem\.psd-new"
psd = PSDImage.open(PSD)
layers = list(psd)


def checker(rgb, a):
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    ck = (((yy // 8) + (xx // 8)) % 2).astype(np.float32)
    g = 0.25 + 0.35 * ck
    bg = np.dstack([g, g * 0.4, g])
    return rgb * a + bg * (1 - a)


def flat(layer):
    a = np.array(layer.numpy(), np.float32)
    if a.max() > 2:
        a /= 255.0
    if a.shape[0] == 0:
        return None
    comp = checker(a[..., :3], a[..., 3:4])
    return Image.fromarray((np.clip(comp, 0, 1) * 255).astype(np.uint8), "RGB")


which = [int(x) for x in sys.argv[1:]] or [24, 25, 26, 27]
tiles = []
for i in which:
    im = flat(layers[i])
    if im is None:
        continue
    im.thumbnail((430, 430), Image.LANCZOS)
    tiles.append((i, layers[i].name, im))

cols = 2
rows = (len(tiles) + cols - 1) // cols
cw, ch = 450, 380
sheet = Image.new("RGB", (cols * cw, rows * ch), (12, 24, 22))
d = ImageDraw.Draw(sheet)
for k, (i, name, im) in enumerate(tiles):
    ox, oy = (k % cols) * cw, (k // cols) * ch
    sheet.paste(im, (ox + 8, oy + 24))
    d.text((ox + 8, oy + 6), "layer %d  %s  %s" % (i, name, layers[i].bbox), fill=(255, 220, 120))
p = os.path.join(OUT, "_frames.png")
sheet.save(p, optimize=True)
print("wrote", p, os.path.getsize(p))

comp = psd.composite()
comp = comp.convert("RGB")
comp.thumbnail((430, 640), Image.LANCZOS)
p2 = os.path.join(OUT, "_composite-small.png")
comp.save(p2, optimize=True)
print("wrote", p2, os.path.getsize(p2))
