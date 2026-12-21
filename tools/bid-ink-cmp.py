"""Compare the live values with the reference's own, measured the same way.

For the reference, the ink is what the asset lost: |reference - asset|.
For the app,     the ink is what the artwork does not have: |app - asset render|.
Same criterion, same units, so the sizes and centres are directly comparable.
"""
import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
HEAD = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-head.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946
SX, SY, SW, SH, K = 14.55, 308.94, 400.92, 314.13, 2.0
mx = lambda x: (SX + (x - 37) / 1007 * SW) * K
my = lambda y: (SY + (y - 812) / 789 * SH) * K

asset = np.asarray(Image.open(BODY).convert("RGB"), dtype=np.float32)
ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)[BY0:BY0 + 655, BX0:BX0 + 999]
d_ref = np.abs(ref - asset).max(axis=2)

app = np.asarray(Image.open(SHOT).convert("RGB"), dtype=np.float32)
canvas = np.zeros_like(app)
def paste(png, x, y, w, h):
    x0, y0 = int(round(x)), int(round(y))
    a = np.asarray(Image.open(png).convert("RGB").resize((int(round(w)), int(round(h))), Image.LANCZOS), dtype=np.float32)
    canvas[y0:y0 + a.shape[0], x0:x0 + a.shape[1]] = a
paste(HEAD, SX * K, SY * K, SW * K, .17115 * SH * K)
paste(BODY, (SX + .0040 * SW) * K, (SY + .16988 * SH) * K, .9921 * SW * K, .83010 * SH * K)
d_app = np.abs(app - canvas).max(axis=2)

REG = {"cartouche": (430, 1175, 690, 1305), "quick lens": (105, 1170, 260, 1305), "last bid": (355, 1065, 470, 1125)}

def box_ref(x0, y0, x1, y1, thr=90):
    sub = d_ref[y0 - BY0:y1 - BY0, x0 - BX0:x1 - BX0]
    ys, xs = np.where(sub > thr)
    if not len(ys):
        return None
    return (x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max(), len(ys))

def box_app(x0, y0, x1, y1, thr=90):
    ax0, ay0, ax1, ay1 = int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))
    sub = d_app[ay0:ay1, ax0:ax1]
    ys, xs = np.where(sub > thr)
    if not len(ys):
        return None
    sx, sy = (mx(1) - mx(0)), (my(1) - my(0))
    return (x0 + xs.min() / sx, x0 + xs.max() / sx, y0 + ys.min() / sy, y0 + ys.max() / sy, len(ys))

print("%-11s %-34s %-34s" % ("region", "reference ink (ref px)", "app ink (ref px)"))
for name, (x0, y0, x1, y1) in REG.items():
    a = box_ref(x0, y0, x1, y1)
    b = box_app(x0, y0, x1, y1)
    fa = "x %.1f..%.1f (w %.1f) y %.1f..%.1f (h %.1f) c(%.1f,%.1f) n=%d" % (
        a[0], a[1], a[1] - a[0] + 1, a[2], a[3], a[3] - a[2] + 1, (a[0] + a[1]) / 2, (a[2] + a[3]) / 2, a[4]) if a else "none"
    fb = "x %.1f..%.1f (w %.1f) y %.1f..%.1f (h %.1f) c(%.1f,%.1f) n=%d" % (
        b[0], b[1], b[1] - b[0] + 1, b[2], b[3], b[3] - b[2] + 1, (b[0] + b[1]) / 2, (b[2] + b[3]) / 2, b[4]) if b else "none"
    print("%-11s %-34s %-34s" % (name, fa, fb))
    if a and b:
        rw = (a[1] - a[0] + 1) / (b[1] - b[0] + 1)
        rh = (a[3] - a[2] + 1) / (b[3] - b[2] + 1)
        print("            width ratio ref/app %.3f   height ratio %.3f   centre shift dx %+.1f dy %+.1f ref px"
              % (rw, rh, (a[0] + a[1]) / 2 - (b[0] + b[1]) / 2, (a[2] + a[3]) / 2 - (b[2] + b[3]) / 2))

# per-column profile of the grey line, to see exactly what sits where
print("\ngrey line: max |diff| per column (ref x 360..470), 'R' reference vs 'A' app")
cols = range(360, 471, 2)
def prof(d, x, y0, y1, isapp=False):
    if isapp:
        ax, ay0, ay1 = int(round(mx(x))), int(round(my(y0))), int(round(my(y1)))
        return d[ay0:ay1, ax-1:ax+2].max()
    return d[y0 - BY0:y1 - BY0, x - BX0:x1 - 0].max() if False else d[y0 - BY0:y1 - BY0, x - BX0].max()

r_prof = [(x, int(d_ref[1065 - BY0:1125 - BY0, x - BX0].max())) for x in cols]
a_prof = [(x, int(d_app[int(round(my(1065))):int(round(my(1125))), int(round(mx(x)))].max())) for x in cols]
print("  x   : " + " ".join("%4d" % x for x, _ in r_prof))
print("  ref : " + " ".join("%4d" % v for _, v in r_prof))
print("  app : " + " ".join("%4d" % v for _, v in a_prof))
