import os, shutil
from PIL import Image
import numpy as np

src = r"D:\shelem\.psd-miz"
dst = r"D:\shelem\backend\cmd\play\web\assets\ui-miz"
os.makedirs(dst, exist_ok=True)

# layer index -> destination name (the owner's own, better-cut layers)
MAP = {
    1:   "mz-ground.jpg",   # the green table photo (kept as the reference copy)
    7:   "mz-bar.png",      # bottom bar plate
    8:   "mz-chip-teal.png",
    9:   "mz-chip-gold.png",
    10:  "mz-ic-mic.png",
    11:  "mz-ic-cam.png",
    12:  "mz-ic-back.png",
    13:  "mz-ic-gear.png",
    14:  "mz-card.png",     # the info card
    17:  "mz-ring.png",     # one seat ring (all four are the same art)
    21:  "mz-plaque.png",
    22:  "mz-badge.png",
    25:  "mz-dot-on.png",   # the green glowing online dot
    148: "mz-club.png",
}

import glob
for idx, name in MAP.items():
    g = glob.glob(os.path.join(src, "L%03d_*.png" % idx))
    if not g:
        print("MISSING layer", idx)
        continue
    p = g[0]
    im = Image.open(p).convert("RGBA")
    if name.endswith(".jpg"):
        bg = Image.new("RGB", im.size, (0, 0, 0))
        bg.paste(im, mask=im.split()[3])
        bg.save(os.path.join(dst, name), quality=92)
    else:
        im.save(os.path.join(dst, name))
    print(f"{name:18s} <- {os.path.basename(p):40s} {im.size}")

# the offline dot: the same art, re-tinted to red (green pixels only)
p = os.path.join(dst, "mz-dot-on.png")
a = np.array(Image.open(p).convert("RGBA")).astype(np.int16)
r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
greenish = (g > r) & (g > b)
out = a.copy()
out[..., 0] = np.where(greenish, np.clip(g * 0.98 + 30, 0, 255), r)
out[..., 1] = np.where(greenish, np.clip(g * 0.22 + 8, 0, 255), g)
out[..., 2] = np.where(greenish, np.clip(b * 0.30 + 8, 0, 255), b)
Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(os.path.join(dst, "mz-dot-off.png"))
print("mz-dot-off.png     <- re-tinted from", os.path.basename(p))
