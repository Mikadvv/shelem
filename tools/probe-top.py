# -*- coding: utf-8 -*-
"""Sample the top rows and the right column of sheet vs app to find the dark
bands the coarse map shows."""
from PIL import Image

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
APP = r"D:\shelem\docs\screens\t-app.png"
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
app = Image.open(APP).convert("RGB")

XS = [5, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750]
for y in (2, 8, 16, 24, 32, 60, 120):
    ra = " ".join("%3d" % (sum(ref.getpixel((x, y))) // 3) for x in XS)
    ap = " ".join("%3d" % (sum(app.getpixel((x, y))) // 3) for x in XS)
    print("y=%-4d SHEET %s" % (y, ra))
    print("      APP   %s" % ap)

print("\nRGB at a few of the dark app pixels:")
for (x, y) in ((100, 8), (300, 8), (350, 16), (740, 8), (600, 40), (700, 40), (100, 40)):
    print("  app(%3d,%3d) = %s     sheet = %s" % (x, y, app.getpixel((x, y)), ref.getpixel((x, y))))

print("\nright column x=740, y 0..140 (app | sheet):")
for y in range(0, 141, 10):
    print("  y=%3d app=%-16s sheet=%s" % (y, app.getpixel((740, y)), ref.getpixel((740, y))))

print("\nicon boxes mean luma (sheet | app):")
BOXES = [("back", 10, 28, 96, 114), ("gear", 96, 28, 182, 114),
         ("mic", 10, 112, 96, 198), ("cam", 96, 112, 182, 198),
         ("chatmic", 18, 1260, 90, 1332), ("chatcam", 92, 1260, 165, 1332),
         ("smile", 166, 1259, 239, 1332), ("gift", 241, 1259, 314, 1332),
         ("msgbar", 312, 1256, 756, 1338)]
for (name, x0, y0, x1, y1) in BOXES:
    s = 0; n = 0
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 2):
            s += sum(ref.getpixel((x, y))) / 3.0
            n += 1
    r = s / n
    s = 0; n = 0
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 2):
            s += sum(app.getpixel((x, y))) / 3.0
            n += 1
    print("  %-8s sheet=%6.1f  app=%6.1f" % (name, r, s / n))
