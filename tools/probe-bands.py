# -*- coding: utf-8 -*-
"""Row profiles of specific bands in sheet vs app, so a band's top/bottom can
be read off directly (counts per 8-row stripe)."""
from PIL import Image

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
APP = r"D:\shelem\docs\screens\t-app.png"
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
app = Image.open(APP).convert("RGB")

green = lambda r, g, b: g - max(r, b) > 25
dark = lambda r, g, b: (r + g + b) / 3.0 < 95

BANDS = [
    ("hokm button  x 10..270 y 940..1160", 10, 270, 940, 1160, green),
    ("pass button  x 500..750 y 940..1160", 500, 750, 940, 1160, green),
    ("infobar      x 210..540 y 960..1140", 210, 540, 960, 1140, dark),
    ("wallet       x 550..756 y 0..230", 550, 756, 0, 230, dark),
    ("topbar       x 0..240 y 0..230", 0, 240, 0, 230, dark),
    ("hand band    x 0..756 y 1100..1300", 0, 756, 1100, 1300, dark),
]


def profile(img, x0, x1, y0, y1, pred):
    rows = []
    for y in range(y0, y1, 8):
        c = sum(1 for x in range(x0, x1, 2) if pred(*img.getpixel((x, y))))
        rows.append(c)
    return rows


for (name, x0, x1, y0, y1, pred) in BANDS:
    a = profile(ref, x0, x1, y0, y1, pred)
    b = profile(app, x0, x1, y0, y1, pred)
    print("\n== %s ==" % name)
    print("   y    sheet  app")
    for i, y in enumerate(range(y0, y1, 8)):
        bar_a = "#" * min(30, a[i] // 3)
        bar_b = "#" * min(30, b[i] // 3)
        print("%5d  %4d %-30s | %4d %s" % (y, a[i], bar_a, b[i], bar_b))
