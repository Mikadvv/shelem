import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BX0, BY0 = 41, 946
SX, SY, SW, SH, K = 14.55, 308.94, 400.92, 314.13, 2.0
mx = lambda x: (SX + (x - 37) / 1007 * SW) * K
my = lambda y: (SY + (y - 812) / 789 * SH) * K

# ---- 1. the asset's alpha channel ------------------------------------------
rgba = np.asarray(Image.open(BODY).convert("RGBA"))
al = rgba[:, :, 3]
print("asset alpha: zeros %d of %d (%.2f%%)  min %d max %d" % (
    int((al == 0).sum()), al.size, (al == 0).mean() * 100, al.min(), al.max()))
ys, xs = np.where(al == 0)
if len(ys):
    print("  zero-alpha bbox frame y %d..%d x %d..%d  (ref y %d..%d x %d..%d)" % (
        ys.min(), ys.max(), xs.min(), xs.max(), ys.min() + BY0, ys.max() + BY0, xs.min() + BX0, xs.max() + BX0))
for name, (x, y) in {"lens centre": (178, 1235), "lens patch corner": (130, 1214),
                     "cartouche patch": (470, 1225), "grey patch": (380, 1090),
                     "plate beside cartouche": (560, 1210)}.items():
    print("  alpha at %-22s ref(%d,%d) = %d   rgb = %s" % (name, x, y, al[y - BY0, x - BX0], rgba[y - BY0, x - BX0, :3]))

# ---- 2. what the app actually painted versus the reference ------------------
app = np.asarray(Image.open(SHOT).convert("RGB"), dtype=np.float32)
ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
def at(img, x, y):
    return tuple(int(v) for v in img[int(round(my(y))), int(round(mx(x)))])

print("\n                                reference        app        asset")
for name, (x, y) in {"lens field (150,1280)": (150, 1280), "lens field (200,1220)": (200, 1220),
                     "lens field (230,1240)": (230, 1240), "cartouche patch (470,1225)": (470, 1225),
                     "cartouche patch (600,1270)": (600, 1270), "plate edge (455,1200)": (455, 1200),
                     "grey patch (380,1090)": (380, 1090), "grey bg (420,1095)": (420, 1095)}.items():
    print("  %-26s #%02x%02x%02x       #%02x%02x%02x   #%02x%02x%02x" % (
        name, *[int(v) for v in ref[y, x]], *at(app, x, y), *rgba[y - BY0, x - BX0, :3]))

# ---- 3. where is the lens disc in each? ------------------------------------
def disc(img, x0, y0, x1, y1, thr=62):
    sub = img[int(round(my(y0))):int(round(my(y1))), int(round(mx(x0))):int(round(mx(x1)))]
    lum = sub @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    m = lum < thr
    ys, xs = np.where(m)
    if not len(ys):
        return None
    # centre of mass of the dark disc
    return (x0 + (xs.min() + xs.max()) / 2 / ((mx(1) - mx(0))), y0 + (ys.min() + ys.max()) / 2 / ((my(1) - my(0))),
            xs.max() - xs.min() + 1, ys.max() - ys.min() + 1)

print("\nlens disc (dark region) in ref-coords:  x0..x1 width, y0..y1 height")
for tag, img in (("reference", ref), ("app", app)):
    d = disc(img, 100, 1150, 260, 1330)
    print("  %-9s centre (%.1f, %.1f)  size %dx%d device px" % (tag, d[0], d[1], d[2], d[3]))
print("  (device px -> ref px: divide by %.4f)" % ((mx(1) - mx(0))))

def ink(img, x0, y0, x1, y1, thr=110):
    sub = img[int(round(my(y0))):int(round(my(y1))), int(round(mx(x0))):int(round(mx(x1)))]
    lum = sub @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    ys, xs = np.where(lum > thr)
    if not len(ys):
        return None
    sx, sy = (mx(1) - mx(0)), (my(1) - my(0))
    return (x0 + xs.min() / sx, x0 + xs.max() / sx, y0 + ys.min() / sy, y0 + ys.max() / sy)

print("\nlens value ink, in ref coords:")
for tag, img in (("reference", ref), ("app", app)):
    i = ink(img, 108, 1180, 250, 1300)
    print("  %-9s x %.1f..%.1f (w %.1f)  y %.1f..%.1f (h %.1f)  centre (%.1f, %.1f)" % (
        tag, i[0], i[1], i[1] - i[0] + 1, i[2], i[3], i[3] - i[2] + 1, (i[0] + i[1]) / 2, (i[2] + i[3]) / 2))

print("\ncartouche value ink, in ref coords:")
for tag, img in (("reference", ref), ("app", app)):
    i = ink(img, 440, 1190, 660, 1290)
    print("  %-9s x %.1f..%.1f (w %.1f)  y %.1f..%.1f (h %.1f)  centre (%.1f, %.1f)" % (
        tag, i[0], i[1], i[1] - i[0] + 1, i[2], i[3], i[3] - i[2] + 1, (i[0] + i[1]) / 2, (i[2] + i[3]) / 2))
