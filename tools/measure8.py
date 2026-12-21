import os, json
import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
KIT = r"D:\shelem\backend\cmd\play\web\assets\ui-h"

sh = Image.open(SHEET).convert("RGB")
W, H = sh.size
a = np.asarray(sh).astype(np.int16)
mx = a.max(axis=2); mn = a.min(axis=2)
sat = (mx - mn)
# "ink" = strongly coloured (icons/bars are gold/blue/teal; the stone ground is grey)
ink = (sat > 55) & (mx > 60)

def clusters(mask, axis, min_gap=6, min_len=6):
    prof = mask.any(axis=axis)
    idx = np.where(prof)[0]
    out = []
    if len(idx) == 0:
        return out
    s = idx[0]; p = idx[0]
    for i in idx[1:]:
        if i - p > min_gap:
            if p - s + 1 >= min_len:
                out.append((s, p))
            s = i
        p = i
    if p - s + 1 >= min_len:
        out.append((s, p))
    return out

def bbox_of(mask, x0, x1, y0, y1):
    sub = mask[y0:y1, x0:x1]
    ys, xs = np.where(sub)
    if len(xs) == 0:
        return None
    return (x0 + xs.min(), y0 + ys.min(), x0 + xs.max(), y0 + ys.max())

print("sheet", W, H)
print("\n== TOP band (y 0..175) columns ==")
top = ink[0:175, :]
for (x0, x1) in clusters(top, 0, min_gap=8, min_len=10):
    bb = bbox_of(ink, x0, x1 + 1, 0, 175)
    print(f"  x {x0:4d}..{x1:4d}  ({x0/W:6.4f}..{x1/W:6.4f})  bbox={bb}  h_frac={(bb[3]-bb[1]+1)/H:6.4f} t={(bb[1])/H:6.4f}")

print("\n== BOTTOM band (y 1150..1344) columns ==")
bot = ink[1150:1344, :]
for (x0, x1) in clusters(bot, 0, min_gap=8, min_len=10):
    bb = bbox_of(ink, x0, x1 + 1, 1150, 1344)
    print(f"  x {x0:4d}..{x1:4d}  ({x0/W:6.4f}..{x1/W:6.4f})  bbox={bb}  w_frac={(bb[2]-bb[0]+1)/W:6.4f} t={(bb[1])/H:6.4f} h_frac={(bb[3]-bb[1]+1)/H:6.4f}")

print("\n== kit files ==")
for f in sorted(os.listdir(KIT)):
    if not f.endswith(".png"):
        continue
    im = Image.open(os.path.join(KIT, f))
    arr = np.asarray(im.convert("RGBA"))
    al = arr[:, :, 3] > 8
    ys, xs = np.where(al)
    if len(xs) == 0:
        print(f"  {f:18s} {im.size} EMPTY")
        continue
    bb = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
    print(f"  {f:18s} {str(im.size):12s} alpha-bbox={bb}  pad l={bb[0]} r={im.width-1-bb[2]} t={bb[1]} b={im.height-1-bb[3]}")
