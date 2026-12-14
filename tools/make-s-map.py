# -*- coding: utf-8 -*-
"""ASCII luma map of sheet 9 regions: trays, capsule, avatars, notch, button."""
from PIL import Image
import sys

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (9).png"
im = Image.open(REF).convert("RGBA")
px = im.load()


def ch(x, y):
    r, g, b, a = px[x, y]
    if a < 8:
        return " "
    l = (r + g + b) / 3.0
    if r > 165 and g > 125 and b < 125:
        return "Y"                      # gold
    if l < 68:
        return "#"
    if l < 100:
        return "+"
    if l < 135:
        return ":"
    if l < 180:
        return "."
    return " "


def show(x0, x1, y0, y1, st=6):
    print("map x %d..%d y %d..%d step %d" % (x0, x1, y0, y1, st))
    print("     " + "".join(str((x // st) % 10) for x in range(x0, x1, st)))
    for y in range(y0, y1, st):
        print("%5d" % y + "".join(ch(x, y) for x in range(x0, x1, st)))


show(60, 700, 385, 600, 8)          # row 1 full
print()
show(60, 420, 385, 600, 4)          # row 1 left trays
print()
show(420, 700, 385, 600, 4)         # row 1 right capsule
print()
show(80, 680, 180, 275, 8)          # toggle
print()
show(60, 690, 288, 366, 8)          # pills
print()
show(460, 740, 16, 145, 4)          # bars
print()
show(30, 100, 40, 115, 2)           # back chevron
