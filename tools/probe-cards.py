# -*- coding: utf-8 -*-
"""Colour slices: where the hokm button really ends, and the size of one hand
card in the sheet."""
from PIL import Image

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
APP = r"D:\shelem\docs\screens\t-app.png"
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
app = Image.open(APP).convert("RGB")

print("sheet, row y=1050 (through the hokm button), x 0..40 and 190..240:")
for x in list(range(0, 42, 4)) + list(range(190, 242, 4)):
    print("  x=%3d %s" % (x, ref.getpixel((x, 1050))))
print("\nsheet, column x=100, y 960..1010 and 1085..1120:")
for y in list(range(960, 1012, 4)) + list(range(1085, 1122, 4)):
    print("  y=%4d %s" % (y, ref.getpixel((100, y))))

print("\nsheet, row y=1040 through the pass button, x 540..580 and 730..756:")
for x in list(range(540, 582, 4)) + list(range(730, 756, 4)):
    print("  x=%3d %s" % (x, ref.getpixel((x, 1040))))


def colprofile(img, x, y0, y1, label):
    print("\n%s column x=%d:" % (label, x))
    prev = None
    for y in range(y0, y1, 3):
        r, g, b = img.getpixel((x, y))
        l = (r + g + b) / 3.0
        c = ("card" if l > 205 else "bg" if 95 < l < 205 else "dark")
        if c != prev:
            print("  y=%4d %-5s rgb=%s" % (y, c, (r, g, b)))
            prev = c


colprofile(ref, 50, 1080, 1270, "SHEET leftmost hand card")
colprofile(app, 50, 1080, 1270, "APP   leftmost hand card")
colprofile(ref, 400, 1080, 1270, "SHEET middle hand card")
colprofile(app, 400, 1080, 1270, "APP   middle hand card")
