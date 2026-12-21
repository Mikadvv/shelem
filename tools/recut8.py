import os
import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
KIT = r"D:\shelem\backend\cmd\play\web\assets\ui-h"

im = Image.open(SHEET).convert("RGBA")
a = np.asarray(im)
al = a[:, :, 3]
H, W = al.shape
print("sheet", W, H)

PIECES = [
    ("h-medal.png",     (10, 6, 140, 160)),
    ("h-bar-coin.png",  (325, 14, 600, 86)),
    ("h-bar-teth.png",  (325, 78, 600, 150)),
    ("h-ic-gear.png",   (610, 16, 675, 84)),
    ("h-ic-menu.png",   (680, 22, 738, 78)),
    ("h-ic-bell.png",   (680, 80, 740, 146)),
    ("h-nav-1.png",     (25, 1240, 125, 1312)),
    ("h-nav-2.png",     (186, 1240, 266, 1312)),
    ("h-nav-3.png",     (325, 1205, 430, 1312)),
    ("h-nav-4.png",     (489, 1240, 569, 1312)),
    ("h-nav-5.png",     (640, 1240, 720, 1312)),
]

rows = []
for name, (x0, y0, x1, y1) in PIECES:
    sub = al[y0:y1, x0:x1] > 4
    ys, xs = np.where(sub)
    if len(xs) == 0:
        print(name, "EMPTY")
        continue
    bx0, bx1 = x0 + int(xs.min()), x0 + int(xs.max())
    by0, by1 = y0 + int(ys.min()), y0 + int(ys.max())
    cut = im.crop((bx0, by0, bx1 + 1, by1 + 1))
    cut.save(os.path.join(KIT, name))
    w = cut.width
    h = cut.height
    rows.append((name, bx0, by0, w, h))
    print(f"  {name:16s} x {bx0:4d}..{bx1:4d} y {by0:4d}..{by1:4d} ({w}x{h})  "
          f"l {bx0/W:.4f} t {by0/W:6.4f} w {w/W:.4f} h {h/W:.4f}")

# rewrite kit8.txt for the pieces we touched
p = os.path.join(KIT, "kit8.txt")
keep = []
for line in open(p, encoding="utf-8"):
    nm = line.split()[0]
    if nm in [r[0] for r in rows]:
        continue
    keep.append(line.rstrip("\n"))
fresh = []
for (name, bx, by, w, h) in rows:
    fresh.append(f"{name:16s} x {bx:4d}..{bx+w-1:4d} y {by:4d}..{by+h-1:4d} ({w:3d}x{h:3d})  "
                 f"l {bx/W:.4f} t {by/1344:.4f} w {w/W:.4f} h {h/1344:.4f}")
open(p, "w", encoding="utf-8").write("\n".join(fresh + keep) + "\n")
print("\n== kit8.txt now ==")
print(open(p, encoding="utf-8").read())
