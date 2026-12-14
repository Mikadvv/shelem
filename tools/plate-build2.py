# -*- coding: utf-8 -*-
"""Build the live profile's card skin from the owner's new frame layers (v2).

The composed frame (Layer 28 body + 27 inner mat + 26 ornate outer) is an 822x435
plate whose ink box is a rounded gold rail (ring thickness 97 px = the design unit)
with four leaf-filigree corners, an inner gold mat, a centre crest, a gold tab at
the top-right and an emerald gem on each side rail.

For CSS `border-image` the ring must be *clean*: the crest / tab / side gems are
removed and shipped as separate pieces instead.  The fills are chosen so they are
provably seam-free:

* the rail lines run horizontally, so the crest zone is filled by interpolating
  each ROW between the columns just left and just right of the crest (this keeps
  the mat's horizontal centre-brightening gradient intact);
* the vertical side rails are column-constant, so each gem zone is filled by
  interpolating each COLUMN between the rows just above and just below the gem;
* the tab is removed by mirroring the left half onto the right half (the ring is
  then perfectly symmetric, which is why the tab must come back as an overlay).

out: assets/ui-p/pf-card-ring.png    clean 9-slice ring (slices 140 / 145)
     assets/ui-p/pf-fr-crest.png     top-centre crest
     assets/ui-p/pf-fr-tab.png       top-right gold tab
     assets/ui-p/pf-fr-gem.png       side rail emerald gem
"""
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-p"
SLICE_LR, SLICE_TB = 145, 140
RING = 97
BOX = (14, 423, 19, 814)          # rail-box rows, cols inside the ink box

# fill windows (rail-box coords), measured in ring-extent2.py / ring-zone.py
CREST = dict(r0=26, r1=80, c0=292, c1=504)     # ink rows 30..73, cols 302..493
GEM = dict(r0=164, r1=248, c0=0, c1=62)        # gem rows ~172..240, cols 0..56
TAB = dict(r0=0, r1=52, c0=552, c1=794)        # cut from the ORIGINAL (pre-mirror)


def load():
    a = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
    m = a[..., 3] > 0.02
    ys, xs = np.where(m)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def save(arr, name):
    a = np.clip(arr, 0, 1)
    a[a[..., 3] < 0.004] = 0.0
    img = Image.fromarray((np.rint(a * 255)).astype(np.uint8), "RGBA")
    p = os.path.join(OUT, name)
    img.save(p, optimize=True)
    print("  %-18s %s  %d B" % (name, "%dx%d" % img.size, os.path.getsize(p)))
    return p


def rowblend(lo, hi, n):
    """lo/hi: (rows,4) -> (rows,n,4), linear left->right."""
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)[None, :, None]
    return lo[:, None, :] + (hi - lo)[:, None, :] * t


def colblend(lo, hi, n):
    """lo/hi: (cols,4) -> (n,cols,4), linear top->bottom."""
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)[:, None, None]
    return lo[None, :, :] + (hi - lo)[None, :, :] * t


F = load()
print("plate", F.shape)
R = F[BOX[0]:BOX[1], BOX[2]:BOX[3]]
H, W = R.shape[:2]
half = W // 2
print("rail box %dx%d" % (W, H))
SYM = np.concatenate([R[:, :half + 1], R[:, :half + 1][:, ::-1]], axis=1)[:, :W]
print("mirrored -> symmetric %dx%d (tab gone)" % (W, H))

CLEAN = SYM.copy()

# ---- crest: per-row horizontal interpolation ---------------------------------
r0, r1, c0, c1 = CREST["r0"], CREST["r1"], CREST["c0"], CREST["c1"]
left = SYM[r0:r1 + 1, c0 - 1]
right = SYM[r0:r1 + 1, c1 + 1]
CLEAN[r0:r1 + 1, c0:c1 + 1] = rowblend(left, right, c1 - c0 + 1)
print("crest fill  rows %d..%d cols %d..%d  (row-wise blend col %d <-> col %d)"
      % (r0, r1, c0, c1, c0 - 1, c1 + 1))

# ---- side gems: per-column vertical interpolation ----------------------------
g0, g1, gc0, gc1 = GEM["r0"], GEM["r1"], GEM["c0"], GEM["c1"]
above = SYM[g0 - 1, gc0:gc1 + 1]
below = SYM[g1 + 1, gc0:gc1 + 1]
col = colblend(above, below, g1 - g0 + 1)
CLEAN[g0:g1 + 1, gc0:gc1 + 1] = col
CLEAN[g0:g1 + 1, W - gc1 - 1:W - gc0] = col[:, ::-1]
print("gem fill    rows %d..%d cols %d..%d + mirror (column-wise blend row %d <-> %d)"
      % (g0, g1, gc0, gc1, g0 - 1, g1 + 1))

save(CLEAN, "pf-card-ring.png")


# ---- separate ornament pieces, cut from the un-mirrored plate ----------------
def cut(d):
    return F[BOX[0] + d["r0"]:BOX[0] + d["r1"] + 1, BOX[2] + d["c0"]:BOX[2] + d["c1"] + 1]


crest = cut(dict(r0=24, r1=72, c0=290, c1=506))
tab = cut(TAB)
gem = cut(dict(r0=162, r1=250, c0=0, c1=62))
save(crest, "pf-fr-crest.png")
save(tab, "pf-fr-tab.png")
save(gem, "pf-fr-gem.png")
for stale in ("pf-fr-dia.png",):
    p = os.path.join(OUT, stale)
    if os.path.exists(p):
        os.remove(p)
        print("  removed stale", stale)

print("\n--- CSS geometry (fr = ring thickness = %d px) ---" % RING)
for nm, arr in (("crest", crest), ("tab", tab), ("gem", gem)):
    h, w = arr.shape[:2]
    print("  %-5s %3dx%-3d -> w=%.3f*fr  h=%.3f*fr" % (nm, w, h, w / RING, h / RING))
print("  border-image-slice: %d %d %d %d fill" % (SLICE_TB, SLICE_LR, SLICE_TB, SLICE_LR))
print("  border-width: fr*%.3f (top/bottom)  fr*%.3f (left/right)"
      % (SLICE_TB / RING, SLICE_LR / RING))
print("  crest centre: %.3f*fr from the left edge, top=%.3f*fr" % ((BOX[2] + 290 + 108 - 19) / RING,
                                                                  (24 + 0) / RING))
print("  tab right edge at col %.3f*fr from the right" % ((795 - TAB["c1"]) / RING))


# ---- previews ---------------------------------------------------------------
def on_check(img, tile=12):
    hh, ww = img.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    ck = (((yy // tile) + (xx // tile)) % 2).astype(np.float32)
    g = 0.20 + 0.14 * ck
    bg = np.dstack([g, g, g])
    a = img[..., 3:4]
    return np.dstack([img[..., :3] * a + bg * (1 - a), np.ones_like(a)])


prev = CLEAN.copy()
prev[SLICE_TB, :, :3] = [1, 0, 0]; prev[H - SLICE_TB, :, :3] = [1, 0, 0]
prev[:, SLICE_LR, :3] = [1, 0, 0]; prev[:, W - SLICE_LR, :3] = [1, 0, 0]
shot = on_check(prev)
Image.fromarray((np.clip(shot, 0, 1) * 255).astype(np.uint8), "RGBA").save(
    os.path.join(SCR, "ring-preview.png"))

tiles = [((280, 0, 520, 100), 3), ((0, 150, 70, 265), 3), ((520, 0, 795, 70), 3)]
pads = 8
wid = max((t[0][2] - t[0][0]) * t[1] for t in tiles) + 2 * pads
hgt = sum((t[0][3] - t[0][1]) * t[1] + pads for t in tiles) + pads
sheet = Image.new("RGBA", (wid, hgt), (24, 24, 28, 255))
y = pads
for box, f in tiles:
    c = on_check(CLEAN[box[1]:box[3], box[0]:box[2]], 8)
    im = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8), "RGBA")
    im = im.resize((im.width * f, im.height * f), Image.NEAREST)
    sheet.paste(im, (pads, y), im)
    y += im.height + pads
sheet.save(os.path.join(SCR, "ring-zoom.png"))
print("previews -> ring-preview.png / ring-zoom.png")
