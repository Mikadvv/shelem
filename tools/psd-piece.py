# -*- coding: utf-8 -*-
"""Crop one region of one PSD layer (canvas coordinates) onto a checkerboard.

    python tools/psd-piece.py out.png <layerIndex> x0,y0,x1,y1 [zoom]
"""
import sys
import numpy as np
from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
out = sys.argv[1]
idx = int(sys.argv[2])
x0, y0, x1, y1 = [int(v) for v in sys.argv[3].split(",")]
zoom = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0

psd = PSDImage.open(PSD)
lay = list(psd)[idx]
box = lay.bbox
a = np.array(lay.numpy(), np.float32)
if a.max() > 2:
    a /= 255.0
lx0, ly0 = max(0, x0 - box[0]), max(0, y0 - box[1])
lx1, ly1 = min(a.shape[1], x1 - box[0]), min(a.shape[0], y1 - box[1])
crop = a[ly0:ly1, lx0:lx1]
h, w = crop.shape[0], crop.shape[1]
yy, xx = np.mgrid[0:h, 0:w]
ck = (((yy // 6) + (xx // 6)) % 2).astype(np.float32)
bg = np.dstack([0.30 + 0.16 * ck, 0.30 + 0.16 * ck, 0.38 + 0.16 * ck])
img = np.clip(crop[..., :3] * crop[..., 3:4] + bg * (1 - crop[..., 3:4]), 0, 1) * 255
im = Image.fromarray(img.astype(np.uint8), "RGB")
if zoom != 1.0:
    im = im.resize((round(im.width * zoom), round(im.height * zoom)), Image.LANCZOS)
im.save(out, optimize=True)
print(out, im.size, "layer", idx, lay.name, "box", box)
