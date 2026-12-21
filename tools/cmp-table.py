# -*- coding: utf-8 -*-
"""Crop the app out of a full-viewport shot -> 756x1344, then compare it with
the sheet numerically: coarse whole-screen maps, green dot positions, the chat
strip profile and the bottom card band."""
from PIL import Image
import os
import sys

SHOT = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\docs\screens\t-p6.png"
OUT = r"D:\shelem\docs\screens\t-app.png"
REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
AX, AY, AW, AH = 117, 59, 432, 768

im = Image.open(SHOT).convert("RGB")
# the shot is 1:1 with CSS px (verified: the app's lit ground spans exactly 432
# columns starting at the CSS x of the app), so the app rect is used verbatim.
k = 1.0
box = (round(AX * k), round(AY * k), round((AX + AW) * k), round((AY + AH) * k))
app = im.crop(box).resize((756, 1344), Image.LANCZOS)
app.save(OUT)
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
print("shot %s %s k=%.4f crop %s -> %s" % (os.path.basename(SHOT), im.size, k, box, OUT))


def clas(img, x, y):
    r, g, b = img.getpixel((x, y))
    l = (r + g + b) / 3.0
    if r > 150 and g > 110 and b < 120 and r - b > 45:
        return "Y"
    if g - max(r, b) > 25:
        return "G"
    if l > 215:
        return "0"
    if l < 45:
        return "#"
    if l < 95:
        return ":"
    if l < 175:
        return "."
    return " "


def coarse(img, step=24, ystep=48):
    rows = []
    for y in range(0, 1344, ystep):
        rows.append("%4d %s" % (y, "".join(clas(img, min(x, 755), min(y, 1343))
                                          for x in range(0, 756, step))))
    return rows


print("\n===== coarse maps: SHEET (left) | APP (right) =====")
for a, b in zip(coarse(ref), coarse(app)):
    print("S %s   A %s" % (a, b))


def dots(img, label):
    pts = []
    for y in range(0, 1344, 2):
        for x in range(0, 756, 2):
            r, g, b = img.getpixel((x, y))
            if g > 185 and g - max(r, b) > 50:
                pts.append((x, y))
    cl = []
    for (x, y) in pts:
        for c in cl:
            if abs(c[0] / c[2] - x) < 26 and abs(c[1] / c[2] - y) < 26:
                c[0] += x; c[1] += y; c[2] += 1; break
        else:
            cl.append([x, y, 1])
    print("%s dots: %s" % (label, " ".join("(%.0f,%.0f n=%d)" % (c[0] / c[2], c[1] / c[2], c[2])
                                           for c in sorted(cl, key=lambda c: -c[2])[:6])))


dots(ref, "SHEET")
dots(app, "APP  ")


def runs(img, y, x0, x1, pred, minlen=3):
    out = []; s = None
    for x in range(x0, x1):
        d = pred(*img.getpixel((x, y)))
        if d and s is None:
            s = x
        elif not d and s is not None:
            out.append((s, x - 1)); s = None
    if s is not None:
        out.append((s, x1 - 1))
    return [(a, b) for a, b in out if b - a >= minlen]


bright = lambda r, g, b: (r + g + b) / 3.0 > 95
dark = lambda r, g, b: (r + g + b) / 3.0 < 95

print("\n===== chat strip: bright runs (icons / message bar) at y=1298 =====")
for name, img in (("SHEET", ref), ("APP  ", app)):
    print("%s %s" % (name, runs(img, 1298, 0, 756, bright)))

print("\n===== chat strip top edge: first dark row at x=380 and x=20 =====")
for name, img in (("SHEET", ref), ("APP  ", app)):
    col = []
    for x in (20, 380, 736):
        yy = None
        for y in range(1150, 1344):
            if dark(*img.getpixel((x, y))):
                yy = y; break
        col.append("x=%d y=%s" % (x, yy))
    print("%s %s" % (name, " ".join(col)))

print("\n===== hand band: card columns at y=1180 (non-background runs) =====")


def notbg(r, g, b):
    l = (r + g + b) / 3.0
    return not (95 < l < 205 and max(r, g, b) - min(r, g, b) < 26)


for name, img in (("SHEET", ref), ("APP  ", app)):
    rr = runs(img, 1180, 0, 756, notbg, 4)
    print("%s n=%d %s" % (name, len(rr), rr[:14]))

print("\n===== |sheet - app| grid (6 cols x 8 rows of 126x168 px) =====")
tot = 0
for gy in range(8):
    line = ""
    for gx in range(6):
        s = 0
        n = 0
        for y in range(gy * 168, gy * 168 + 168, 4):
            for x in range(gx * 126, gx * 126 + 126, 4):
                a = ref.getpixel((x, y))
                b = app.getpixel((x, y))
                s += abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])
                n += 1
        v = s / (3.0 * n)
        tot += v
        line += "%6.1f" % v
    print("y %4d..%4d %s" % (gy * 168, gy * 168 + 168, line))
print("frame mean |diff| = %.1f luma levels" % (tot / 48.0))
