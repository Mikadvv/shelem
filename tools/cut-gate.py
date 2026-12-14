# -*- coding: utf-8 -*-
"""Cut the gate's two painted buttons out of the panel art (g-panel.png).

The gate is the owner's PSD: one flat panel image with the buttons painted on it.
A flat image cannot lift a button on hover or push it in on a press, so each
button is cut out here as its own sprite and laid back down at exactly the
rectangle it came from - at rest nothing is visible, and on hover/press only the
button moves.

Each button is a gold-rimmed plaque and the panel also carries a small free gem
where the rim meets the panel's border.  The rim mask (warm gold only, so the
gems' cyan cores are not what defines the shape) gives each plaque's true
rectangle; the sprite is that rectangle masked by a rounded rectangle whose radius
matches the art, with the gem riding inside it.

Run:  python tools/cut-gate.py
Out:  backend/cmd/play/web/assets/ui-g/g-btn-{google,guest}.png
      and the rectangles it used, on stdout (the CSS in home.html uses them).
"""
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = r"backend\cmd\play\web\assets\ui-g\g-panel.png"
OUT = r"backend\cmd\play\web\assets\ui-g"

im = Image.open(SRC).convert("RGBA")
a = np.asarray(im.convert("RGB")).astype(np.int16)
W, H = im.size
R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
gold = (R - B > 55) & (R > 130) & (G > 90)

# the window that holds each button and nothing else: the Google plaque ends at
# y 174 and the guest plaque starts below it, so the windows cannot share a row.
WIN = {"google": (20, 76, 480, 186), "guest": (20, 178, 465, 266)}
RAD = {"google": 22, "guest": 16}
out = {}
for name, (x0, y0, x1, y1) in WIN.items():
    m = np.zeros_like(gold)
    m[y0:y1, x0:x1] = gold[y0:y1, x0:x1]
    ys, xs = np.where(m)
    bx0, bx1, by0, by1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    pad = 2
    sx0, sy0 = max(0, bx0 - pad), max(0, by0 - pad)
    sx1, sy1 = min(W, bx1 + 1 + pad), min(H, by1 + 1 + pad)
    crop = im.crop((sx0, sy0, sx1, sy1))
    w, h = crop.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=RAD[name], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(0.7))   # a soft edge, no staircase
    crop.putalpha(mask)
    path = OUT + "\\g-btn-" + name + ".png"
    crop.save(path)
    frac = [round(sx0 / W, 5), round(sy0 / H, 5), round(w / W, 5), round(h / H, 5)]
    out[name] = dict(px=[sx0, sy0, w, h], frac=frac, radius=RAD[name])
    print("[%s] rim x %d..%d y %d..%d -> sprite %dx%d at %d,%d  frac %s"
          % (name, bx0, bx1, by0, by1, w, h, sx0, sy0, frac))

# the acceptance box the panel paints empty: the tick goes on its own outline
g2 = (R - B > 40) & (R > 120)
sub = np.zeros_like(g2)
sub[262:300, 340:382] = g2[262:300, 340:382]
ys, xs = np.where(sub)
rl = [int(xs.min()), int(ys.min()), int(xs.max()) - int(xs.min()) + 1, int(ys.max()) - int(ys.min()) + 1]
out["rules"] = dict(px=rl, frac=[round(rl[0] / W, 5), round(rl[1] / H, 5),
                                 round(rl[2] / W, 5), round(rl[3] / H, 5)])
print("[rules] box px %s  frac %s" % (rl, out["rules"]["frac"]))
print(json.dumps(out, ensure_ascii=False))
