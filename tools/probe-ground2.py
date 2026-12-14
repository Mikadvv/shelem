# -*- coding: utf-8 -*-
"""Which supplied art is the sheet's ground?  Compare each candidate with the
sheet over the sheet's own flat grey background pixels."""
from PIL import Image
import os

D = r"D:\shelem\استایل جدید"
ref = Image.open(os.path.join(D, "Gemini_Generated_Image (7).png")).convert("RGB")
W, H = ref.size
rp = ref.load()

grey = []
for y in range(0, H, 4):
    for x in range(0, W, 4):
        r, g, b = rp[x, y]
        l = (r + g + b) / 3.0
        if 100 < l < 185 and max(r, g, b) - min(r, g, b) < 22:
            grey.append((x, y, r, g, b))
print("grey background pixels sampled:", len(grey), "of", (W // 4) * (H // 4))
mx = sum(p[2] for p in grey) / len(grey)
my = sum(p[3] for p in grey) / len(grey)
mz = sum(p[4] for p in grey) / len(grey)
print("sheet grey mean rgb = (%.1f, %.1f, %.1f)" % (mx, my, mz))

rows = []
for f in sorted(os.listdir(D)):
    p = os.path.join(D, f)
    if not (os.path.isfile(p) and f.lower().endswith((".png", ".jpg", ".jpeg", ".webp"))):
        continue
    try:
        im = Image.open(p).convert("RGB").resize((W, H), Image.LANCZOS)
    except Exception as e:
        continue
    ip = im.load()
    tot = 0
    for (x, y, r, g, b) in grey:
        q = ip[x, y]
        tot += abs(q[0] - r) + abs(q[1] - g) + abs(q[2] - b)
    mad = tot / (3.0 * len(grey))
    mm = sum(sum(ip[x, y]) / 3.0 for (x, y, _, _, _) in grey[::37]) / len(grey[::37])
    rows.append((mad, f, mm))
rows.sort()
print("\nmean |diff| over the sheet's grey pixels (lower = closer), and their mean luma there:")
for mad, f, mm in rows[:12]:
    print("  %6.2f  %-46s luma=%6.1f" % (mad, f, mm))

# where is the sheet grey vs dark?  coarse map of the sheet itself
print("\ncoarse sheet map (24px cells): .=grey :=darker #=dark Y=gold G=green 0=very light")
for y in range(0, H, 48):
    line = ""
    for x in range(0, W, 24):
        r, g, b = rp[min(x, W - 1), min(y, H - 1)]
        l = (r + g + b) / 3.0
        if r > 150 and g > 110 and b < 120 and r - b > 45:
            c = "Y"
        elif g - max(r, b) > 25:
            c = "G"
        elif l > 215:
            c = "0"
        elif l < 45:
            c = "#"
        elif l < 95:
            c = ":"
        elif l < 175:
            c = "."
        else:
            c = " "
        line += c
    print("%4d %s" % (y, line))
