"""Measure the live values exactly: bright pixels the artwork does not have.

The artwork's own bright pixels (the grey line's label and colon, the plate's
gold frame, the lens rim) are known from the asset, so subtracting them leaves
only what CSS drew.  Centre and size come from luminance-weighted moments, which
need no threshold tuning.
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
LUM = np.array([0.299, 0.587, 0.114], dtype=np.float32)

def lum(a): return a @ LUM

# ---- artwork rendered the way the browser renders it ------------------------
app = np.asarray(Image.open(SHOT).convert("RGB"), dtype=np.float32)
canvas = np.zeros_like(app)
def paste(png, x, y, w, h):
    x0, y0 = int(round(x)), int(round(y))
    a = np.asarray(Image.open(png).convert("RGB").resize((int(round(w)), int(round(h))), Image.LANCZOS), dtype=np.float32)
    canvas[y0:y0 + a.shape[0], x0:x0 + a.shape[1]] = a
paste(HEAD, SX * K, SY * K, SW * K, .17115 * SH * K)
paste(BODY, (SX + .0040 * SW) * K, (SY + .16988 * SH) * K, .9921 * SW * K, .83010 * SH * K)

T = 120.0
def live_box(x0, y0, x1, y1):
    """Bounding box + moments of app-bright pixels the artwork lacks."""
    ax0, ay0, ax1, ay1 = int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))
    la = lum(app[ay0:ay1, ax0:ax1])
    lc = lum(canvas[ay0:ay1, ax0:ax1])
    m = (la > T) & (lc <= T - 25)
    if m.sum() < 8:
        return None
    ys, xs = np.where(m)
    w = la[m] - lc[m]
    sy, sx = (my(1) - my(0)), (mx(1) - mx(0))
    X = x0 + xs / sx; Y = y0 + ys / sy
    W = w / w.sum()
    cx = (X * W).sum(); cy = (Y * W).sum()
    vx = ((X - cx) ** 2 * W).sum(); vy = ((Y - cy) ** 2 * W).sum()
    return dict(bx0=X.min(), bx1=X.max(), by0=Y.min(), by1=Y.max(),
                cx=cx, cy=cy, wx=np.sqrt(12 * vx), wy=np.sqrt(12 * vy), n=int(m.sum()))

def ref_box(x0, y0, x1, y1):
    """The reference's own ink: the reference minus the asset, in frame coords."""
    ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)[BY0:BY0 + 655, BX0:BX0 + 999]
    asset = np.asarray(Image.open(BODY).convert("RGB"), dtype=np.float32)
    d = np.abs(ref - asset).max(axis=2)
    sub = d[y0 - BY0:y1 - BY0, x0 - BX0:x1 - BX0]
    m = sub > 90
    ys, xs = np.where(m)
    w = sub[m]
    X = x0 + xs.astype(float); Y = y0 + ys.astype(float)
    W = w / w.sum()
    cx = (X * W).sum(); cy = (Y * W).sum()
    vx = ((X - cx) ** 2 * W).sum(); vy = ((Y - cy) ** 2 * W).sum()
    return dict(bx0=X.min(), bx1=X.max(), by0=Y.min(), by1=Y.max(),
                cx=cx, cy=cy, wx=np.sqrt(12 * vx), wy=np.sqrt(12 * vy), n=int(m.sum()))

REG = {"cartouche": (440, 1180, 680, 1300), "quick lens": (110, 1180, 250, 1295), "last bid": (355, 1065, 460, 1120)}
print("%-11s %-46s %s" % ("region", "reference ink", "app ink (live)"))
for name, (x0, y0, x1, y1) in REG.items():
    a, b = ref_box(x0, y0, x1, y1), live_box(x0, y0, x1, y1)
    fmt = lambda d: ("box x %.1f..%.1f y %.1f..%.1f  c(%.1f,%.1f)  equiv %.1fx%.1f  n=%d"
                     % (d["bx0"], d["bx1"], d["by0"], d["by1"], d["cx"], d["cy"], d["wx"], d["wy"], d["n"]))
    print("%-11s %-46s %s" % (name, fmt(a), fmt(b) if b else "none"))
    if b:
        print("            -> size scale needed: x %.3f  y %.3f   shift dx %+.1f dy %+.1f (ref px)"
              % (a["wx"] / b["wx"], a["wy"] / b["wy"], a["cx"] - b["cx"], a["cy"] - b["cy"]))
