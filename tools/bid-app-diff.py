"""Isolate what CSS drew on top of the artwork, and compare it with the reference.

The app renders bid-head.png / bid-body.png as 100% x 100% backgrounds, so the
same assets can be resampled here into the app's device space.  Everything the
app shows that the asset does not must be the live text: its ink box in
reference-pixel coordinates is directly comparable with the reference screenshot.
"""
import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
HEAD = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-head.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946
SX, SY, SW, SH, K = 14.55, 308.94, 400.92, 314.13, 2.0      # sheet rect, CSS px
mx = lambda x: (SX + (x - 37) / 1007 * SW) * K
my = lambda y: (SY + (y - 812) / 789 * SH) * K

app = np.asarray(Image.open(SHOT).convert("RGB"), dtype=np.float32)
H, W = app.shape[:2]
canvas = np.zeros_like(app)

def paste(png, x, y, w, h):
    x0, y0 = int(round(x)), int(round(y))
    im = Image.open(png).convert("RGB").resize((int(round(w)), int(round(h))), Image.LANCZOS)
    a = np.asarray(im, dtype=np.float32)
    canvas[y0:y0 + a.shape[0], x0:x0 + a.shape[1]] = a
    return (x0, y0, a.shape[1], a.shape[0])

print("head art device rect", paste(HEAD, SX * K, SY * K, SW * K, 0.17115 * SH * K))
print("body art device rect", paste(BODY, (SX + .0040 * SW) * K, (SY + .16988 * SH) * K, .9921 * SW * K, .83010 * SH * K))

d = np.abs(app - canvas).max(axis=2)
print("\ndiff app vs asset-render: mean %.2f  px>40 %d  px>90 %d" % (d.mean(), int((d > 40).sum()), int((d > 90).sum())))

def inkbox(name, x0, y0, x1, y1, thr=90):
    ax0, ay0, ax1, ay1 = int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))
    sub = d[ay0:ay1, ax0:ax1]
    ys, xs = np.where(sub > thr)
    sx, sy = (mx(1) - mx(0)), (my(1) - my(0))
    if not len(ys):
        return "%-11s no pixels above %d" % (name, thr)
    bx0, bx1 = x0 + xs.min() / sx, x0 + xs.max() / sx
    by0, by1 = y0 + ys.min() / sy, y0 + ys.max() / sy
    return ("%-11s x %.1f..%.1f (w %.1f)  y %.1f..%.1f (h %.1f)  centre (%.1f, %.1f)  px %d"
            % (name, bx0, bx1, bx1 - bx0 + 1, by0, by1, by1 - by0 + 1, (bx0 + bx1) / 2, (by0 + by1) / 2, len(ys)))

print("\nwhat the app drew (reference px):")
print(inkbox("cartouche", 430, 1180, 670, 1300))
print(inkbox("quick", 105, 1170, 255, 1305))
print(inkbox("last bid", 360, 1070, 450, 1120))

ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
lum = lambda a: a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
def refink(name, x0, y0, x1, y1, thr=110):
    sub = lum(ref[y0:y1, x0:x1])
    ys, xs = np.where(sub > thr)
    print("%-11s x %d..%d (w %d)  y %d..%d (h %d)  centre (%.1f, %.1f)"
          % (name, x0 + xs.min(), x0 + xs.max(), xs.max() - xs.min() + 1,
             y0 + ys.min(), y0 + ys.max(), ys.max() - ys.min() + 1,
             x0 + (xs.min() + xs.max()) / 2, y0 + (ys.min() + ys.max()) / 2))
print("\nwhat the reference has (reference px):")
refink("cartouche", 444, 1193, 652, 1286)
refink("quick", 128, 1212, 227, 1258)
refink("last bid", 365, 1082, 440, 1109)

# residual seams: the artwork patch areas, ignoring the live text pixels
for name, (x0, y0, x1, y1) in {"lens field": (128, 1212, 227, 1258), "plate": (444, 1193, 652, 1286),
                               "grey": (368, 1082, 441, 1109)}.items():
    ax0, ay0, ax1, ay1 = int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))
    sub = d[ay0:ay1, ax0:ax1]
    keep = sub < 90
    print("%-11s non-text pixels: mean %.2f max %.0f   (text pixels %d of %d)"
          % (name, sub[keep].mean() if keep.any() else -1, sub[keep].max() if keep.any() else -1,
             int((~keep).sum()), sub.size))

pair = Image.new("RGB", (W, H * 2 + 8), (255, 0, 255))
pair.paste(Image.fromarray(canvas.clip(0, 255).astype(np.uint8)), (0, 0))
pair.paste(Image.fromarray(app.clip(0, 255).astype(np.uint8)), (0, H + 8))
pair.save(r"D:\shelem\.psd-new\app-vs-asset.png")
Image.fromarray(np.clip(d * 3, 0, 255).astype(np.uint8)).save(r"D:\shelem\.psd-new\app-diff.png")
print("\nwrote app-vs-asset.png and app-diff.png")
