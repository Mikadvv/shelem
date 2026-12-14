# -*- coding: utf-8 -*-
"""Grid of the sheet's background luma (grey pixels only) so a CSS gradient can
be fitted to it."""
from PIL import Image
import os

D = r"D:\shelem\استایل جدید"
ref = Image.open(os.path.join(D, "Gemini_Generated_Image (7).png")).convert("RGB")
W, H = ref.size
rp = ref.load()

XS = list(range(20, W, 72)) + [W - 20]
YS = list(range(16, H, 84)) + [H - 16]
print("bg luma grid (rows y, cols x); '-' = no grey pixels here")
print("      " + "".join("%6d" % x for x in XS))
for y in YS:
    cells = []
    for x in XS:
        vals = []
        for yy in range(max(0, y - 9), min(H, y + 10)):
            for xx in range(max(0, x - 9), min(W, x + 10)):
                r, g, b = rp[xx, yy]
                l = (r + g + b) / 3.0
                if 100 < l < 200 and max(r, g, b) - min(r, g, b) < 24:
                    vals.append((l, r, g, b))
        if len(vals) < 40:
            cells.append("     -")
        else:
            m = sum(v[0] for v in vals) / len(vals)
            cells.append("%6.0f" % m)
    print("%5d " % y + "".join(cells))

print("\nmean rgb of a few clean patches (grey only):")
for (x, y, label) in [(60, 60, "TL"), (700, 60, "TR"), (380, 30, "TC"),
                      (60, 430, "ML-out"), (700, 430, "MR-out"), (380, 380, "C-top"),
                      (60, 900, "L-low"), (700, 900, "R-low"), (380, 1250, "C-bot"),
                      (20, 1200, "BL"), (736, 1200, "BR")]:
    vals = []
    for yy in range(max(0, y - 14), min(H, y + 15)):
        for xx in range(max(0, x - 14), min(W, x + 15)):
            r, g, b = rp[xx, yy]
            l = (r + g + b) / 3.0
            if 100 < l < 200 and max(r, g, b) - min(r, g, b) < 24:
                vals.append((r, g, b))
    if vals:
        n = len(vals)
        print("  %-7s (%3d,%4d) n=%-4d rgb=(%5.1f,%5.1f,%5.1f)" % (
            label, x, y, n, sum(v[0] for v in vals) / n, sum(v[1] for v in vals) / n,
            sum(v[2] for v in vals) / n))
