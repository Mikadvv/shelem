# -*- coding: utf-8 -*-
"""Contact sheet of a PSD's layers, so every piece can be identified in one look.

    python tools/psd-contact.py out.png [first] [last]
"""
import sys
import numpy as np
from PIL import Image, ImageDraw
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
out = sys.argv[1]
first = int(sys.argv[2]) if len(sys.argv) > 2 else 0
last = int(sys.argv[3]) if len(sys.argv) > 3 else 27

psd = PSDImage.open(PSD)
layers = list(psd)

CELL, PAD, LABEL = 150, 6, 16
cols = 6
idxs = list(range(first, min(last + 1, len(layers))))
rows = (len(idxs) + cols - 1) // cols
sheet = Image.new("RGB", (cols * (CELL + PAD) + PAD, rows * (CELL + LABEL + PAD) + PAD), (24, 24, 34))
d = ImageDraw.Draw(sheet)

for k, i in enumerate(idxs):
    lay = layers[i]
    a = np.array(lay.numpy(), np.float32)
    if a.size == 0:
        continue
    if a.max() > 2:
        a /= 255.0
    alpha = a[..., 3]
    ys, xs = np.where(alpha > 0.02)
    if len(ys) == 0:
        continue
    rgb = a[..., :3][ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    al = alpha[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = al.shape
    yy, xx = np.mgrid[0:h, 0:w]
    ck = (((yy // 6) + (xx // 6)) % 2).astype(np.float32)
    bg = np.dstack([0.55 + 0.10 * ck, 0.10 + 0.10 * ck, 0.55 + 0.10 * ck])
    img = np.clip(rgb * al[..., None] + bg * (1 - al[..., None]), 0, 1) * 255
    im = Image.fromarray(img.astype(np.uint8), "RGB")
    im.thumbnail((CELL, CELL), Image.LANCZOS)
    ox = PAD + (k % cols) * (CELL + PAD)
    oy = PAD + (k // cols) * (CELL + LABEL + PAD)
    sheet.paste(im, (ox + (CELL - im.width) // 2, oy + LABEL + (CELL - im.height) // 2))
    d.text((ox + 2, oy + 2), "%d %s %dx%d" % (i, lay.name.replace("Layer ", "L"), w, h),
           fill=(255, 230, 150))

sheet.save(out, optimize=True)
print(out, sheet.size, len(idxs), "layers")
