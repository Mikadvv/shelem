# -*- coding: utf-8 -*-
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
F = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
m = F[..., 3] > 0.02
ys, xs = np.where(m)
R = F[ys.min():ys.max() + 1, xs.min():xs.max() + 1][14:423, 19:814]
H, W = R.shape[:2]
half = W // 2
SYM = np.concatenate([R[:, :half + 1], R[:, :half + 1][:, ::-1]], axis=1)[:, :W]


def put(img):
    a = np.clip(img, 0, 1)
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    ck = (((yy // 10) + (xx // 10)) % 2).astype(np.float32)
    g = 0.18 + 0.16 * ck
    bg = np.dstack([g, g, g])
    al = a[..., 3:4]
    return np.dstack([a[..., :3] * al + bg * (1 - al), np.ones_like(al)])


def crop(box, f):
    c = put(SYM[box[1]:box[3], box[0]:box[2]])
    im = Image.fromarray((c * 255).astype(np.uint8), "RGBA")
    return im.resize((im.width * f, im.height * f), Image.NEAREST)


tiles = [
    ((285, 0, 515, 110), 3),     # crest zone
    ((0, 140, 80, 340), 3),      # left rail: diamond + what follows
    ((0, 0, 300, 160), 1),       # left top corner + start of top band (context)
]
pads = 8
wid = max(t[0][2] - t[0][0] for t in tiles) * 3 + 2 * pads
hgt = sum((t[0][3] - t[0][1]) * t[1] + pads for t in tiles) + pads
sheet = Image.new("RGBA", (wid, hgt), (24, 24, 28, 255))
y = pads
for box, f in tiles:
    t = crop(box, f)
    sheet.paste(t, (pads, y), t)
    print(box, "->", t.size, "y", y)
    y += t.height + pads
out = os.path.join(SCR, "ring-zone.png")
sheet.save(out)
print("saved", out, sheet.size, os.path.getsize(out))
print("x guide: crest zone abs cols 302..493 -> local", (302 - 285) * 3, (493 - 285) * 3)
print("y guide: rail rows 166..268 -> local", (166 - 140) * 3, (268 - 140) * 3)
