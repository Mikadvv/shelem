# -*- coding: utf-8 -*-
"""Build the live profile's card skin from the owner's new frame layers.

The composed frame (Layer 28 body + 27 inner mat + 26 ornate outer) is 822x435 on
the PSD canvas.  Its ink box is a rounded gold rail (ring inset 97 px) with four
leaf filigree corners, an inner gold mat, a centre crest, a gold tab at the
top-right and a diamond on each side rail.  For CSS `border-image` the ring must
be *clean*: the crest / tab / side diamonds are removed here (seamlessly, by
copying plain rail blocks - the rail lines run along the edges, so a shift is
invisible) and are shipped as separate little pieces instead.

out: assets/ui-p/pf-card-ring.png   clean 9-slice ring (795x409, slices 140/145)
     assets/ui-p/pf-fr-crest.png    top-centre crest
     assets/ui-p/pf-fr-tab.png      top-right gold tab
     assets/ui-p/pf-fr-dia.png      side rail diamond
"""
import os
import numpy as np
from PIL import Image

SCR = r"D:\shelem\docs\screens"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-p"
SLICE_LR, SLICE_TB = 145, 140          # source px kept 1:1 at the four corners
RING = 97                              # rail+mat thickness: the design scale unit


def load():
    a = np.array(Image.open(os.path.join(SCR, "plate-src.png")).convert("RGBA"), np.float32) / 255.0
    m = a[..., 3] > 0.02
    ys, xs = np.where(m)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def save(arr, name, quant=None):
    a = np.clip(arr, 0, 1)
    a[a[..., 3] < 0.004] = 0.0
    img = Image.fromarray((np.rint(a * 255)).astype(np.uint8), "RGBA")
    if quant:
        img = img.quantize(colors=quant, method=Image.FASTOCTREE)
    p = os.path.join(OUT, name)
    img.save(p, optimize=True)
    print("  %-20s %s  %d B" % (name, "%dx%d" % img.size, os.path.getsize(p)))
    return p


def gold(f):
    r, g, b, al = f[..., 0], f[..., 1], f[..., 2], f[..., 3]
    return (al > 0.5) & (r > 0.42) & (r > b * 1.25)


def runs(mask, gap=3):
    idx = np.where(mask)[0]
    if len(idx) == 0:
        return ()
    out, s, p = [], idx[0], idx[0]
    for i in idx[1:]:
        if i - p > gap:
            out.append((int(s), int(p))); s = i
        p = i
    out.append((int(s), int(p)))
    return tuple(out)


F = load()
print("frame", F.shape)
# rail box inside the ink box: x 19..813, y 14..422
R = F[14:423, 19:814]
H, W = R.shape[:2]
print("rail box %dx%d" % (W, H))

# --- symmetry: is the right half a mirror of the left one? -------------------
half = W // 2
L = R[:, :half + 1]
Rr = R[:, W - half - 1:][:, ::-1]
d = np.abs(L - Rr)
print("symmetry: mean|diff| %.4f  px>0.08 %.2f%%" % (d.mean(), 100.0 * (d.max(-1) > 0.08).mean()))
SYM = np.concatenate([R[:, :half + 1], R[:, :half + 1][:, ::-1]], axis=1)[:, :W]
print("symmetric canvas", SYM.shape, "(tab is gone)")

G = gold(SYM)

# --- ornament column intervals along the top band ---------------------------
T = SLICE_TB
cols = [(x, runs(G[0:T, x])) for x in range(SLICE_LR, W - SLICE_TB - 10, 2)]
modal = {}
for _, s in cols:
    modal[s] = modal.get(s, 0) + 1
plain = max(modal, key=modal.get)
orn = [x for x, s in cols if s != plain]
print("top band plain signature", plain, "| ornament cols", (orn[0], orn[-1]) if orn else None,
      "n=%d" % len(orn))

# --- ornament row intervals along the left band -----------------------------
rows = [(y, runs(G[y, 0:SLICE_LR])) for y in range(SLICE_TB, H - SLICE_TB, 2)]
modal2 = {}
for _, s in rows:
    modal2[s] = modal2.get(s, 0) + 1
plain2 = max(modal2, key=modal2.get)
orn2 = [y for y, s in rows if s != plain2]
print("left band plain signature", plain2, "| ornament rows", (orn2[0], orn2[-1]) if orn2 else None,
      "n=%d" % len(orn2))


def intervals(lst, gap=6):
    out = []
    for v in lst:
        if out and v - out[-1][1] <= gap:
            out[-1][1] = v
        else:
            out.append([v, v])
    return out


# --- inpaint the crest (top band) and the side diamonds ----------------------
# fixed rectangles from the measured geometry (rail-box coords):
#   crest   -> cols 321..473, rows 0..76   (its mirror twin included)
#   diamond -> rows 176..268 inside the left/right bands
CLEAN = SYM.copy()
cx0, cx1 = 300, 496                      # crest patch, with padding
wd = cx1 - cx0 + 1
CLEAN[0:92, cx0:cx1 + 1] = SYM[0:92, 140:140 + wd]      # plain rail block, horizontal shift
print("crest inpaint: cols %d..%d rows 0..91  <- cols %d..%d" % (cx0, cx1, 140, 140 + wd))

dy0, dy1 = 163, 282                      # diamond patch
ht = dy1 - dy0 + 1
def stretch_block(block, h):
    im = Image.fromarray((np.clip(block, 0, 1) * 255).astype(np.uint8), "RGBA")
    return np.array(im.resize((block.shape[1], h), Image.LANCZOS), np.float32) / 255.0
blk = stretch_block(SYM[141:177, 0:SLICE_LR], ht)
CLEAN[dy0:dy1 + 1, 0:SLICE_LR] = blk
CLEAN[dy0:dy1 + 1, W - SLICE_LR:W] = blk[:, ::-1]
print("diamond inpaint: rows %d..%d  <- rows 141..176 stretched" % (dy0, dy1))

save(CLEAN, "pf-card-ring.png")

# --- the separate ornament pieces, cut from the *original* frame ------------
def cut(x0, y0, x1, y1):
    return F[y0:y1 + 1, x0:x1 + 1]


crest = cut(19 + 318, 14 + 0, 19 + 455, 14 + 76)
save(crest, "pf-fr-crest.png")
tab = cut(19 + 560, 14 + 0, 19 + 794, 14 + 46)
save(tab, "pf-fr-tab.png")
dia = cut(19 + 0, 14 + 176, 19 + 44, 14 + 258)
save(dia, "pf-fr-dia.png")

print("\n--- CSS geometry (units of the %d px ring) ---" % RING)
for nm, arr in (("crest", crest), ("tab", tab), ("dia", dia)):
    h, w = arr.shape[:2]
    print("  %-6s %3dx%-3d  -> w=%.3f*fr h=%.3f*fr" % (nm, w, h, w / RING, h / RING))
print("  slices  top/bottom %d  left/right %d  of %dx%d" % (SLICE_TB, SLICE_LR, W, H))
print("  border-width top/bottom = fr*%.3f  left/right = fr*%.3f"
      % (SLICE_TB / RING, SLICE_LR / RING))
print("  centre slice = rows %d..%d cols %d..%d" % (SLICE_TB, H - SLICE_TB - 1,
                                                    SLICE_LR, W - SLICE_LR - 1))

# --- preview: the ring on a checkerboard with slice guides -----------------
prev = CLEAN.copy()
prev[SLICE_TB, :, :3] = [1, 0, 0]; prev[H - SLICE_TB, :, :3] = [1, 0, 0]
prev[:, SLICE_LR, :3] = [1, 0, 0]; prev[:, W - SLICE_LR, :3] = [1, 0, 0]
yy, xx = np.mgrid[0:H, 0:W]
ck = (((yy // 12) + (xx // 12)) % 2).astype(np.float32)
g = 0.20 + 0.14 * ck
bg = np.dstack([g, g, g])
al = prev[..., 3:4]
shot = np.concatenate([prev[..., :3] * al + bg * (1 - al), np.ones_like(al)], axis=-1)
Image.fromarray((np.clip(shot, 0, 1) * 255).astype(np.uint8), "RGBA").save(
    os.path.join(SCR, "ring-preview.png"))
print("preview ->", os.path.join(SCR, "ring-preview.png"))