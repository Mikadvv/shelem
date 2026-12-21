# -*- coding: utf-8 -*-
"""Fine ASCII map of one band, sheet on top of app, so shapes can be compared."""
from PIL import Image
import sys

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
APP = r"D:\shelem\docs\screens\t-app.png"
ref = Image.open(REF).convert("RGB").resize((756, 1344), Image.LANCZOS)
app = Image.open(APP).convert("RGB")

x0, x1, y0, y1, st = (int(v) for v in sys.argv[1:6]) if len(sys.argv) > 5 else (0, 756, 960, 1120, 6)


def ch(img, x, y):
    r, g, b = img.getpixel((x, y))
    l = (r + g + b) / 3.0
    if g - max(r, b) > 25:
        return "G"
    if r > 150 and g > 110 and b < 120 and r - b > 45:
        return "Y"
    if l > 215:
        return "0"
    if l < 45:
        return "#"
    if l < 95:
        return ":"
    if l < 175:
        return "."
    return " "


print("x %d..%d  y %d..%d  step %d   (each col = %d px)" % (x0, x1, y0, y1, st, st))
print("      " + "".join(str((x // 100) % 10) for x in range(x0, x1, st)))
for name, img in (("SHEET", ref), ("APP  ", app)):
    for y in range(y0, y1, st):
        print("%s %4d %s" % (name, y, "".join(ch(img, x, y) for x in range(x0, x1, st))))
    print()
