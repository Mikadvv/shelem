import os
import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
KIT = r"D:\shelem\backend\cmd\play\web\assets\ui-h"
OUT = r"D:\shelem\.psd-new"

sh = Image.open(SHEET).convert("RGB")

def alpha_bbox(p):
    im = Image.open(p).convert("RGBA")
    a = np.asarray(im)[:, :, 3] > 8
    ys, xs = np.where(a)
    if len(xs) == 0:
        return im, None
    return im, (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))

print("== alpha bboxes ==")
for f in sorted(os.listdir(KIT)):
    if f.endswith(".png"):
        im, bb = alpha_bbox(os.path.join(KIT, f))
        if bb is None:
            print(f"  {f:18s} {str(im.size):12s} EMPTY")
        else:
            print(f"  {f:18s} {str(im.size):12s} content={bb} w={bb[2]-bb[0]+1} h={bb[3]-bb[1]+1}")

# ---- bars compare: sheet band vs kit pieces, 1:1 ----
band = sh.crop((250, 0, 700, 180))
tiles = [band]
labels = ["SHEET y0..180 x250..700"]
for f in ["h-bar-coin.png", "h-bar-teth.png"]:
    im, bb = alpha_bbox(os.path.join(KIT, f))
    tiles.append(im.convert("RGB"))
    labels.append(f)
Wt = max(t.width for t in tiles)
Ht = sum(t.height for t in tiles) + 8 * len(tiles)
canvas = Image.new("RGB", (Wt, Ht), (255, 0, 255))
y = 0
for t in tiles:
    canvas.paste(t, (0, y))
    y += t.height + 8
canvas = canvas.resize((Wt * 2, Ht * 2), Image.NEAREST)
p = os.path.join(OUT, "cmp-bars-1x.png")
canvas.save(p)
print("wrote", p, canvas.size)

# ---- bottom row compare: sheet band vs kit nav pieces, 1:1 ----
band = sh.crop((0, 1170, 756, 1344))
tiles = [band]
for f in ["h-nav-1.png", "h-nav-2.png", "h-nav-3.png", "h-nav-4.png", "h-nav-5.png"]:
    im, bb = alpha_bbox(os.path.join(KIT, f))
    tiles.append(im.convert("RGB"))
Wt = max(t.width for t in tiles)
Ht = sum(t.height for t in tiles) + 8 * len(tiles)
canvas = Image.new("RGB", (Wt, Ht), (255, 0, 255))
y = 0
for t in tiles:
    canvas.paste(t, (0, y))
    y += t.height + 8
p = os.path.join(OUT, "cmp-nav-1x.png")
canvas.save(p)
print("wrote", p, canvas.size)
