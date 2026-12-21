# -*- coding: utf-8 -*-
"""Bid-sheet art, final version (v7).

Two assets only:
  bid-head.png  the gold header band, label «پیش بینی امتیاز» baked in
  bid-body.png  the whole olive damask panel with the stepper and both pills
                baked in at their exact design positions, with exactly two live
                regions cleared:
                  * the cartouche interior (the bid value)
                  * the three digits at the left end of
                    «آخرین امتیاز پیشنهاد شده :  ۱۵۰»
                  * the «۱۰۰» inside the quick-bid lens, because JS rewrites it
                    from the deck's minimum bid (۸۵ when the deck has no joker)
Cleared areas are written by HTML text at runtime; the label, its colon and the
«شلم» plate keep their baked glyphs.

Clearing method: only the glyph pixels are touched.  The cartouche interior and
the quick lens are rebuilt by vertical interpolation and then smoothed, so each
reads as one flat field; the digits are replaced by a horizontally shifted copy
of the same damask band, so the texture continues seamlessly.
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
    """Fill each masked run of a column by interpolation between the nearest
    unmasked pixels above and below it."""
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

def boxblur(img, r):
    """Separable box blur via cumulative sums (float64 accumulator: float32
    cumsums overflow on a panel this size)."""
    q = img.astype(np.float64)
    p = np.pad(q, ((r + 1, r), (r + 1, r), (0, 0)), mode="edge")
    c = np.cumsum(np.cumsum(p, 0), 1)
    c = np.pad(c, ((1, 0), (1, 0), (0, 0)), mode="constant")
    h, w, _ = img.shape
    k = 2 * r + 1
    ys = np.arange(h)
    xs = np.arange(w)
    A = c[ys + k, :][:, xs + k]
    B = c[ys, :][:, xs + k]
    C = c[ys + k, :][:, xs]
    D = c[ys, :][:, xs]
    return ((A - B - C + D) / (k * k)).astype(np.float32)

def horiz_copy(block, x0, x1, y0, y1, dx, feather=12):
    """Replace a box with the same rows shifted `dx` px to the left, feathering
    the two vertical seams."""
    out = block.copy()
    srcp = block[y0:y1 + 1, x0 - dx:x1 + 1 - dx]
    dst = out[y0:y1 + 1, x0:x1 + 1]
    w = x1 - x0 + 1
    t = np.ones(w, np.float32)
    for k in range(feather):
        s = 0.5 * (1 - np.cos(np.pi * (k + 1) / (feather + 1)))
        t[k] = s
        t[-1 - k] = s
    out[y0:y1 + 1, x0:x1 + 1] = dst * (1 - t)[None, :, None] + srcp * t[None, :, None]
    return out

def plate_fill(block, mask, interior, dx=None, feather=7, rounds=64):
    """Erase `mask` from a plate interior by growing the surrounding field inward.

    Each masked pixel takes the average of its 4 valid neighbours (valid = inside
    `interior` and not masked), sweeping *inward* from the mask border for a few
    dozen rounds.  A flat plate therefore refills as a flat field that continues
    the plate's own gradient, with nothing copied, smeared or brightened.  Only
    pixels inside the mask are ever written, so rims and edges are untouched."""
    out = block.copy()
    h, w, _ = block.shape
    m = mask.copy()
    valid = interior & ~m
    for _ in range(rounds):
        ef = out.copy()
        up = np.roll(ef, 1, 0); up[0] = 0
        dn = np.roll(ef, -1, 0); dn[-1] = 0
        lf = np.roll(ef, 1, 1); lf[:, 0] = 0
        rt = np.roll(ef, -1, 1); rt[:, -1] = 0
        vf = valid.copy()
        vu = np.roll(vf, 1, 0); vu[0] = False
        vd = np.roll(vf, -1, 0); vd[-1] = False
        vl = np.roll(vf, 1, 1); vl[:, 0] = False
        vr = np.roll(vf, -1, 1); vr[:, -1] = False
        n = (vu + vd + vl + vr).astype(np.float32)
        target = m & (n > 0)
        if not target.any():
            break
        acc = (up * vu[..., None] + dn * vd[..., None] +
               lf * vl[..., None] + rt * vr[..., None])
        out[target] = acc[target] / n[target][..., None]
        valid = valid | target
    patch = np.where(m[..., None], out, 0)
    if feather > 0:
        blur = boxblur(patch, feather)
        wgt = boxblur(m.astype(np.float32)[..., None], feather)
        blur = np.where(wgt > 1e-6, blur / np.maximum(wgt, 1e-6), 0)
        t = np.clip(wgt * 2.5, 0, 1)
        return out * (1 - t) + blur * t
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

# --- the two flat plate interiors, in this local frame
yy, xx = np.mgrid[0:bh, 0:bw]
ry, rx = BY0 + yy, BX0 + xx                     # ref coords
qcy, qcx = 1241.5, 211.5                        # quick lens centre
r_q = np.hypot(ry - qcy, rx - qcx)
interior_q = r_q < 78                           # inside the quick lens rim
interior_c = (ry > 1186) & (ry < 1312) & (rx > 452) & (rx < 706)   # cartouche plate

# --- 1. cartouche interior: the value glyphs live inside the plate's dark field
plate = np.zeros((bh, bw), bool)
plate[230:380, 405:680] = True
gm = gold & plate & dilate(lum < 95, 14)
gm = dilate(gm, 5)
interior_c &= ~gm
body2 = plate_fill(body, gm, interior_c, dx=64, feather=8)
ys = np.where(gm.sum(axis=1) > 1)[0]
xs = np.where(gm.sum(axis=0) > 1)[0]
cart_box = (int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()))
print("cartouche cleaned box local x %d..%d y %d..%d" % cart_box)

# --- 1b. quick-bid lens: its «۱۰۰» is dynamic (۸۵ without a joker deck)
qmask = np.zeros((bh, bw), bool)
qmask[1230 - BY0:1271 - BY0 + 1, 136 - BX0:224 - BX0 + 1] = True
gm2 = gold & qmask & dilate(lum < 95, 10)
gm2 = dilate(gm2, 4)
interior_q &= ~gm2
body2 = plate_fill(body2, gm2, interior_q, dx=44, feather=6)
ys2 = np.where(gm2.sum(axis=1) > 1)[0]
xs2 = np.where(gm2.sum(axis=0) > 1)[0]
quick_box = (int(xs2.min()), int(xs2.max()), int(ys2.min()), int(ys2.max()))
print("quick glyph cleaned local x %d..%d y %d..%d  px=%d" %
      (quick_box[0], quick_box[1], quick_box[2], quick_box[3], int(gm2.sum())))

# --- 2. the three digits at the left end of the grey line
dm = np.zeros((bh, bw), bool)
dm[122:186, 308:358] = lum[122:186, 308:358] > 100
dys = np.where(dm.sum(axis=1) > 0)[0]
dxs = np.where(dm.sum(axis=0) > 0)[0]
print("digit ink  local x %d..%d y %d..%d  px=%d" %
      (dxs.min(), dxs.max(), dys.min(), dys.max(), int(dm.sum())))
dm = dilate(dm, 4)
interior_d = np.zeros((bh, bw), bool)
interior_d[100:210, 240:430] = True                # the grey label band only
interior_d &= ~dm
body2 = plate_fill(body2, dm, interior_d, dx=120, feather=7)
DIG = (308, 358, 130, 178)

mimg = Image.new("L", (bw, bh), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=30, fill=255)
Image.fromarray(np.dstack([np.clip(body2, 0, 255).astype(np.uint8), np.array(mimg)]), "RGBA") \
    .save(os.path.join(DST, "bid-body.png"))

# ---------------------------------------------------------------- geometry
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
put("valtext", BX0 + cart_box[0], BX0 + cart_box[1], BY0 + cart_box[2], BY0 + cart_box[3])
put("quicktext", BX0 + quick_box[0] - 6, BX0 + quick_box[1] + 6,
    BY0 + quick_box[2] - 8, BY0 + quick_box[3] + 8)
put("lasttext", BX0 + 329, BX0 + 671, BY0 + 137, BY0 + 167)
put("lastdigits", BX0 + DIG[0], BX0 + DIG[1], BY0 + DIG[2], BY0 + DIG[3])
for k, v in geo.items():
    print("  %-11s left %.4f top %.4f w %.4f h %.4f" % (k, v["l"], v["t"], v["w"], v["h"]))
json.dump(geo, open(os.path.join(OUT, "bid-geo.json"), "w"), indent=1)
print("total sheet h fraction: %.5f" % ((1601 - 812) / SW))

# ---------------------------------------------------------------- debug views
y0, y1 = 1060, 1146
orig = src[y0:y1, 42:1041]
clean = np.clip(body2[y0 - BY0:y1 - BY0], 0, 255).astype(np.uint8)
gap = np.full((10, orig.shape[1], 3), 255, np.uint8)
both = np.concatenate([orig, gap, clean], axis=0)
Image.fromarray(np.clip(both, 0, 255).astype(np.uint8)) \
    .resize((both.shape[1] * 2, both.shape[0] * 2), Image.LANCZOS) \
    .save(os.path.join(OUT, "cmp-line2.png"))

# cartouche zoom: original vs cleaned
oy0, oy1, ox0, ox1 = 1176 - 24 - BY0, 1322 + 24 - BY0, 447 - 24 - BX0, 712 + 24 - BX0
oa = body[oy0:oy1, ox0:ox1].astype(np.uint8)
ca = np.clip(body2[oy0:oy1, ox0:ox1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 2, both.shape[0] * 2), Image.LANCZOS) \
    .save(os.path.join(OUT, "cmp-cart2.png"))
print("debug: cmp-line2.png, cmp-cart2.png")

# quick lens: original vs cleaned
qy0, qy1 = 1162 - BY0, 1320 + 1 - BY0
qx0, qx1 = 114 - BX0 - 14, 270 + 1 - BX0 + 14
oa = body[qy0:qy1, qx0:qx1].astype(np.uint8)
ca = np.clip(body2[qy0:qy1, qx0:qx1], 0, 255).astype(np.uint8)
gap = np.full((oa.shape[0], 8, 3), 255, np.uint8)
both = np.concatenate([oa, gap, ca], axis=1)
Image.fromarray(both).resize((both.shape[1] * 3, both.shape[0] * 3), Image.LANCZOS) \
    .save(os.path.join(OUT, "cmp-quick.png"))
print("debug: cmp-quick.png")
