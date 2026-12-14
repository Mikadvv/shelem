# -*- coding: utf-8 -*-
"""Shape of the sheet's ground: patch means, radial profile, fine texture."""
from PIL import Image
import os
import math

D = r"D:\shelem\استایل جدید"
ref = Image.open(os.path.join(D, "Gemini_Generated_Image (7).png")).convert("RGB")
W, H = ref.size
rp = ref.load()


def patch(x0, y0, x1, y1, label, greyonly=True):
    vals = []
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b = rp[x, y]
            l = (r + g + b) / 3.0
            if (not greyonly) or (100 < l < 190 and max(r, g, b) - min(r, g, b) < 24):
                vals.append((r, g, b))
    if not vals:
        print("%-16s no grey pixels" % label)
        return
    n = len(vals)
    m = tuple(sum(v[i] for v in vals) / n for i in range(3))
    lum = [sum(v) / 3.0 for v in vals]
    sd = (sum((l - sum(lum) / n) ** 2 for l in lum) / n) ** 0.5
    print("%-16s n=%-6d rgb=(%5.1f,%5.1f,%5.1f) luma=%5.1f sd=%.2f" % (label, n, m[0], m[1], m[2], sum(lum) / n, sd))


print("-- sheet patches --")
patch(0, 0, 40, 30, "top-left")
patch(716, 0, 756, 30, "top-right")
patch(0, 1300, 40, 1344, "btm-left")
patch(716, 1300, 756, 1344, "btm-right")
patch(0, 600, 24, 700, "left-mid")
patch(732, 600, 756, 700, "right-mid")
patch(340, 430, 420, 470, "centre")
patch(340, 0, 420, 18, "top-centre")
patch(60, 400, 160, 500, "left-inner")
patch(600, 400, 700, 500, "right-inner")
patch(300, 1150, 460, 1250, "lower-mid")

print("\n-- radial profile of grey luma about (378, 672) --")
bins = {}
for y in range(0, H, 3):
    for x in range(0, W, 3):
        r, g, b = rp[x, y]
        l = (r + g + b) / 3.0
        if not (100 < l < 190 and max(r, g, b) - min(r, g, b) < 24):
            continue
        d = math.hypot(x - 378, (y - 672) * 0.75)
        k = int(d // 60)
        bins.setdefault(k, []).append(l)
for k in sorted(bins):
    v = bins[k]
    if len(v) > 40:
        print("  r=%4d..%4d  mean=%5.1f  n=%d" % (k * 60, k * 60 + 60, sum(v) / len(v), len(v)))

print("\n-- same profile for the twin frames --")
for name in ("Gemini_Generated_Image (3).png", "Gemini_Generated_Image (4).png",
             "Gemini_Generated_Image (5).png", "Gemini_Generated_Image (2).png"):
    im = Image.open(os.path.join(D, name)).convert("RGB")
    ip = im.load()
    bins = {}
    for y in range(0, H, 4):
        for x in range(0, W, 4):
            r, g, b = ip[x, y]
            l = (r + g + b) / 3.0
            if not (100 < l < 190 and max(r, g, b) - min(r, g, b) < 24):
                continue
            k = int(math.hypot(x - 378, (y - 672) * 0.75) // 90)
            bins.setdefault(k, []).append(l)
    prof = " ".join("%d:%.0f" % (k * 90, sum(v) / len(v)) for k, v in sorted(bins.items()) if len(v) > 60)
    print("  %-38s %s" % (name, prof))
