# -*- coding: utf-8 -*-
"""Build a debug sheet from docs/screens/plate-src.png: full plate + edge zooms."""
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
acc = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
A = acc[..., 3]
ys, xs = np.where(A > 0.02)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
fr = acc[y0:y1 + 1, x0:x1 + 1]
h, w = fr.shape[:2]
print("frame %dx%d  box x%d..%d y%d..%d" % (w, h, x0, x1, y0, y1))


def on_check(img, tile=12):
    hh, ww = img.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    ck = (((yy // tile) + (xx // tile)) % 2).astype(np.float32)
    g = 0.18 + 0.14 * ck
    bg = np.dstack([g, g, g])
    a = img[..., 3:4]
    return np.concatenate([img[..., :3] * a + bg * (1 - a), np.ones_like(a)], axis=-1)


def up(img, k):
    return np.array(Image.fromarray((np.clip(on_check(img), 0, 1) * 255).astype(np.uint8), "RGBA")
                    .resize((img.shape[1] * k, img.shape[0] * k), Image.LANCZOS), np.float32) / 255.0


def tile_of(img, k):
    return np.array(Image.fromarray((np.clip(on_check(img), 0, 1) * 255).astype(np.uint8), "RGBA")
                    .resize((int(img.shape[1] * k), int(img.shape[0] * k)), Image.LANCZOS),
                    np.float32) / 255.0


tiles = {}
tiles["full"] = up(fr, 1) if w < 500 else tile_of(fr, 0.62)
tiles["left"] = up(fr[:, 0:120], 2)
tiles["right"] = up(fr[:, w - 120:], 2)
tiles["top"] = up(fr[0:90, 200:620], 1)
tiles["bot"] = up(fr[h - 70:, 200:620], 2)
for k, v in tiles.items():
    print(k, v.shape)

pad = 10
rows = [("full", "top"), ("left", "right"), ("bot",)]
SW = max(sum(tiles[k].shape[1] for k in r) + pad * (len(r) + 1) for r in rows)
SH = sum(max(tiles[k].shape[0] for k in r) for r in rows) + pad * (len(rows) + 1)
sheet = np.zeros((SH, SW, 4), np.float32)
sheet[..., :3] = 0.05
y = pad
for r in rows:
    x = pad
    for k in r:
        t = tiles[k]
        sheet[y:y + t.shape[0], x:x + t.shape[1]] = t
        x += t.shape[1] + pad
    y += max(tiles[k].shape[0] for k in r) + pad
Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8), "RGBA").save(
    os.path.join(SCR, "plate-mask.png"))
print("sheet", sheet.shape, os.path.getsize(os.path.join(SCR, "plate-mask.png")))
