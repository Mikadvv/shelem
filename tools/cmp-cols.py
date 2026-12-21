# -*- coding: utf-8 -*-
"""Column profiles of sheet vs app: for a few x, the runs of non-background
pixels, so element y positions can be compared directly."""
from PIL import Image

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
APP = r"D:\shelem\docs\screens\t-app.png"
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
app = Image.open(APP).convert("RGB")


def fg(r, g, b):
    l = (r + g + b) / 3.0
    if g - max(r, b) > 25:            # green
        return True
    if r > 150 and g > 110 and b < 120 and r - b > 45:   # gold
        return True
    if l < 95 or l > 205:             # dark or very light
        return True
    return False


def colruns(img, x, y0=0, y1=1344, minlen=6):
    out = []; s = None
    for y in range(y0, y1):
        d = fg(*img.getpixel((x, y)))
        if d and s is None:
            s = y
        elif not d and s is not None:
            out.append((s, y - 1)); s = None
    if s is not None:
        out.append((s, y1 - 1))
    return [r for r in out if r[1] - r[0] >= minlen]


for x in (40, 100, 200, 260, 380, 520, 600, 700, 740):
    rs = colruns(ref, x)
    as_ = colruns(app, x)
    print("x=%-4d SHEET %s" % (x, rs))
    print("      APP   %s" % (as_,))
