# -*- coding: utf-8 -*-
"""Bid-sheet art, final version.

Two assets only:
  bid-head.png  the gold header band, label baked in exactly as designed
  bid-body.png  the whole olive panel with the stepper and both pills baked in,
                with exactly two live regions cleared:
                  * the cartouche interior (the bid value)
                  * the digits at the left end of «آخرین امتیاز پیشنهاد شده : …»
Both cleared areas are then written by HTML text at runtime.
"""
import os
import json
import numpy as np
from PIL import Image, ImageDraw

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
OUT = "D:\\shelem\\.psd-new"
L, T, SW = 37, 812, 1007
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)

def R(x0, x1, y0, y1):
    return src[y0:y1 + 1, x0:x1 + 1].copy()

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

def vertical_interp(block, mask):
    """Fill each masked run in a column by linear interpolation between the
    nearest unmasked pixels above and below it."""
    h, w, _ = block.shape
    out = block.copy()
    for x in range(w):
        col = mask[:, x]
        if not col.any():
            continue
        y = 0
        while y < h:
            if not col[y]:
                y += 1
                continue
            s = y
            while y < h and col[y]:
                y += 1
            e = y - 1
            a = out[max(0, s - 1), x] if s > 0 else out[min(h - 1, e + 1), x]
            b = out[min(h - 1, e + 1), x] if e < h - 1 else a
            n = e - s + 1
            for k in range(n):
                t = (k + 1) / (n + 1)
                out[s + k, x] = a * (1 - t) + b * t
    return out

def band_fill(block, dst_box, src_y, feather=7):
    """Copy a same-size band from another y of the same columns, feathering the
    top and bottom edges into the original."""
    x0, x1, y0, y1 = dst_box
    out = block.copy()
    h = y1 - y0 + 1
    src_band = block[src_y:src_y + h, x0:x1 + 1]
    dst = out[y0:y1 + 1, x0:x1 + 1]
    dst[:] = src_band
    for k in range(feather):
        t = 0.5 * (1 - np.cos(np.pi * (k + 1) / (feather + 1)))   # smoothstep
        orig_t = block[y0 + k, x0:x1 + 1]
        orig_b = block[y1 - k, x0:x1 + 1]
        dst[k] = dst[k] * t + orig_t * (1 - t)
        dst[-1 - k] = dst[-1 - k] * t + orig_b * (1 - t)
    out[y0:y1 + 1, x0:x1 + 1] = dst
    return out

os.makedirs(DST, exist_ok=True)

# ---------------------------------------------------------------- header band
head = R(37, 1043, 812, 946)
mimg = Image.new("L", (head.shape[1], head.shape[0]), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, head.shape[1] - 1, 74], radius=30, fill=255)
md.rectangle([0, 40, head.shape[1] - 1, head.shape[0] - 1], fill=255)
Image.fromarray(np.dstack([np.clip(head, 0, 255).astype(np.uint8), np.array(mimg)]), "RGBA") \
    .save(os.path.join(DST, "bid-head.png"))

# ---------------------------------------------------------------- body panel
body = R(BX0, 1039, BY0, 1600)
bh, bw, _ = body.shape
lum = body.mean(axis=2)
gold = (body[..., 0] > 145) & (body[..., 1] > 105) & (body[..., 2] < 150) & (body[..., 0] - body[..., 2] > 50)

# --- 1. cartouche interior: glyph pixels inside the plate's dark field
plate = np.zeros((bh, bw), bool)
plate[230:380, 405:680] = True
darkish = lum < 95
gm = gold & plate & dilate(darkish, 14)
gm = dilate(gm, 5)
body2 = vertical_interp(body, gm)
ys = np.where(gm.sum(axis=1) > 1)[0]
xs = np.where(gm.sum(axis=0) > 1)[0]
cart_box = (int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()))
print("cartouche cleaned box local x %d..%d y %d..%d" % cart_box)

# --- 2. the digits at the left end of the grey line
#     (find them: bright-ish grey pixels between the paragraph and the plate)
gl = (lum > 92)
sub = np.zeros((bh, bw), bool)
sub[126:182, 300:470] = gl[126:182, 300:470]
sx = np.where(sub.sum(axis=0) > 1)[0]
sy = np.where(sub.sum(axis=1) > 1)[0]
print("digits ink  local x %d..%d y %d..%d" % (sx.min(), sx.max(), sy.min(), sy.max()))
DIG = (int(sx.min()) - 8, int(sx.min()) + 108, 128, 178)
body2 = band_fill(body2, DIG, src_y=182, feather=8)
print("digits clean box %s" % (DIG,))
mimg = Image.new("L", (bw, bh), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=30, fill=255)
Image.fromarray(np.dstack([np.clip(body2, 0, 255).astype(np.uint8), np.array(mimg)]), "RGBA") \
    .save(os.path.join(DST, "bid-body.png"))

# ---------------------------------------------------------------- geometry
def fr(v, base=SW, origin=0):
    return (v - origin) / base

geo = {}
def put(name, x0, x1, y0, y1):
    geo[name] = dict(l=round((x0 - L) / SW, 5), t=round((y0 - T) / SW, 5),
                     w=round((x1 - x0 + 1) / SW, 5), h=round((y1 - y0 + 1) / SW, 5))

put("head", 37, 1043, 812, 946)
put("body", BX0, 1039, BY0, 1600)
put("quick", 114, 270, 1162, 1320)
put("minus", 292, 390, 1212, 1302)
put("cart", 447, 712, 1176, 1322)
put("plus", 724, 836, 1208, 1306)
put("slam", 838, 966, 1162, 1320)
put("pass", 114, 492, 1412, 1530)
put("ok", 586, 966, 1412, 1530)
# value text box: the cleaned cartouche box, in dialog coords
put("valtext", BX0 + cart_box[0], BX0 + cart_box[1], BY0 + cart_box[2], BY0 + cart_box[3])
# grey line box: whole line as measured (local x 329..671, y 137..167)
put("lasttext", BX0 + 329, BX0 + 671, BY0 + 137, BY0 + 167)
put("lastdigits", BX0 + DIG[0], BX0 + DIG[1], BY0 + DIG[2], BY0 + DIG[3])
for k, v in geo.items():
    print("  %-11s left %.4f top %.4f w %.4f h %.4f" % (k, v["l"], v["t"], v["w"], v["h"]))
json.dump(geo, open(os.path.join(OUT, "bid-geo.json"), "w"), indent=1)
print("total sheet h fraction: %.5f" % ((1601 - 812) / SW))

# ---------------------------------------------------------------- debug view
dbg = src[760:1700, 0:1080].copy()
dbg[BY0 - 760:1601 - 760, BX0:1040] = np.clip(body2, 0, 255).astype(np.uint8)
Image.fromarray(np.clip(dbg, 0, 255).astype(np.uint8)) \
    .resize((dbg.shape[1] * 2, dbg.shape[0] * 2), Image.LANCZOS) \
    .save(os.path.join(OUT, "bid-clean2.png"))
print("debug: bid-clean2.png")