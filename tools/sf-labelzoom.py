# -*- coding: utf-8 -*-
"""Zoom the baked green pill area and the capsule-star area on a checkerboard."""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
OUT = r"D:\shelem\.psd-new\sf-label-zoom.png"

CHECK = 8


def checker(h, w):
    yy, xx = np.mgrid[0:h, 0:w]
    c = ((yy // CHECK + xx // CHECK) % 2) * 60 + 90
    return np.dstack([c, c, c]).astype(np.float64)


def crop(name, box, scale):
    a = np.asarray(Image.open(D + "\\" + name).convert("RGBA")).astype(np.float64)
    x0, y0, x1, y1 = box
    p = a[y0:y1, x0:x1]
    h, w = p.shape[:2]
    bg = checker(h, w)
    al = p[..., 3:4] / 255.0
    comp = p[..., :3] * al + bg * (1 - al)
    im = Image.fromarray(comp.clip(0, 255).astype(np.uint8), "RGB")
    im = im.resize((w * scale, h * scale), Image.NEAREST)
    return np.asarray(im).astype(np.uint8)


tiles = []
for v, xoff in (("gold", 124), ("silver", 124)):
    tiles.append(crop("sf-%s.png" % v, (90, 0, 330, 140), 3))
tiles.append(crop("sf-gold.png", (240, 385, 340, 475), 4))
tiles.append(crop("sf-silver.png", (220, 385, 320, 475), 4))

W = max(t.shape[1] for t in tiles)
Hs = sum(t.shape[0] for t in tiles) + 8 * len(tiles)
canvas = np.full((Hs, W, 3), 30, np.uint8)
y = 0
for t in tiles:
    canvas[y:y + t.shape[0], 0:t.shape[1]] = t
    y += t.shape[0] + 8
Image.fromarray(canvas, "RGB").save(OUT)
print("wrote", OUT, canvas.shape)
