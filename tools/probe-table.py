# -*- coding: utf-8 -*-
"""Numeric probe: cut-art alpha boxes + reference-sheet ring geometry.
No image viewing required - everything is printed as numbers."""
from PIL import Image
import os

U = r"D:\shelem\backend\cmd\play\web\assets\ui-t"


def abbox(p):
    im = Image.open(p).convert("RGBA")
    a = im.getchannel("A")
    hard = a.point(lambda v: 255 if v > 128 else 0)
    print("%-22s size=%-11s alpha=%-22s hard=%s" % (
        os.path.basename(p), str(im.size), str(a.getbbox()), str(hard.getbbox())))


for f in ["t-seat-ring.png", "t-mic-round.png", "t-level-32.png", "t-level-24.png",
          "t-level-21.png", "t-level-18.png", "t-coin-disc.png", "t-tether-disc.png",
          "t-gold-label.png", "t-msgbar.png", "t-btn-hokm.png", "t-btn-pass.png",
          "t-ic-back.png", "t-ic-chatmic.png", "t-info-card.png", "t-ground.jpg"]:
    p = os.path.join(U, f)
    if os.path.exists(p):
        abbox(p)
    else:
        print("%-22s MISSING" % f)

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
im = Image.open(REF).convert("RGB")
W, H = im.size
px = im.load()
print("\nref", W, H)

# --- yellow glow (my own turn ring) --------------------------------------
xs = []; ys = []
for y in range(0, H, 2):
    for x in range(0, W, 2):
        r, g, b = px[x, y]
        if r > 190 and g > 150 and b < 120:
            xs.append(x); ys.append(y)
if xs:
    cx = sum(xs) / len(xs); cy = sum(ys) / len(ys)
    print("yellow n=%d  cx=%.1f cy=%.1f  x %d..%d  y %d..%d  frac x=%.4f y=%.4f"
          % (len(xs), cx, cy, min(xs), max(xs), min(ys), max(ys), cx / W, cy / W))

# --- bright green dots ---------------------------------------------------
pts = []
for y in range(0, H, 2):
    for x in range(0, W, 2):
        r, g, b = px[x, y]
        if g > 185 and g - max(r, b) > 50:
            pts.append((x, y))
cl = []
for (x, y) in pts:
    for c in cl:
        if abs(c[0] / c[2] - x) < 26 and abs(c[1] / c[2] - y) < 26:
            c[0] += x; c[1] += y; c[2] += 1; break
    else:
        cl.append([x, y, 1])
for c in sorted(cl, key=lambda c: -c[2])[:8]:
    print("dot  x=%6.1f y=%6.1f n=%-4d  frac x=%.4f y=%.4f"
          % (c[0] / c[2], c[1] / c[2], c[2], c[0] / c[2] / W, c[1] / c[2] / W))


def runs(y, x0, x1, thr=118):
    out = []; s = None
    for x in range(x0, x1):
        l = sum(px[x, y]) / 3
        d = l < thr
        if d and s is None:
            s = x
        elif not d and s is not None:
            out.append((s, x - 1)); s = None
    if s is not None:
        out.append((s, x1 - 1))
    return [(a, b) for a, b in out if b - a >= 3]


def vruns(x, y0, y1, thr=118):
    out = []; s = None
    for y in range(y0, y1):
        l = sum(px[x, y]) / 3
        d = l < thr
        if d and s is None:
            s = y
        elif not d and s is not None:
            out.append((s, y - 1)); s = None
    if s is not None:
        out.append((s, y1 - 1))
    return [(a, b) for a, b in out if b - a >= 3]


print("\n-- dark horizontal runs (rings) --")
for name, fy, x0, x1 in [("s2", 0.406, 250, 520), ("s3", 0.786, 0, 260),
                         ("s1", 0.786, 490, 756), ("own", 1.159, 240, 520)]:
    y = int(fy * W)
    print("%-4s y=%d  %s" % (name, y, runs(y, x0, x1)))

print("\n-- dark vertical runs through ring centres --")
for name, fx, y0, y1 in [("s2", 0.500, 150, 460), ("own", 0.499, 700, 1050)]:
    x = int(fx * W)
    print("%-4s x=%d  %s" % (name, x, vruns(x, y0, y1)))

# --- own ring: bright ring band (the glow) -------------------------------
print("\n-- glow band vertical runs at own centre x --")
x = int(0.499 * W)
band = []
s = None
for y in range(700, 1060):
    r, g, b = px[x, y]
    hot = r > 150 and g > 120 and b < 130
    if hot and s is None:
        s = y
    elif not hot and s is not None:
        band.append((s, y - 1)); s = None
print([b for b in band if b[1] - b[0] >= 2])
