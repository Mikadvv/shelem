# -*- coding: utf-8 -*-
"""ASCII luma map of the sheet around a seat: no image viewing needed."""
from PIL import Image
import sys

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
im = Image.open(REF).convert("RGB")
px = im.load()


def ch(x, y):
    r, g, b = px[x, y]
    l = (r + g + b) / 3.0
    if g > 185 and g - max(r, b) > 45:
        return "G"                      # bright green status dot
    if r > 165 and g > 130 and b < 120:
        return "Y"                      # gold / glow
    if l < 80:
        return "#"
    if l < 110:
        return "+"
    if l < 140:
        return ":"
    if l < 175:
        return "."
    return " "


def show(x0, x1, y0, y1, st=6):
    print("map x %d..%d y %d..%d step %d (cols are x, rows are y)" % (x0, x1, y0, y1, st))
    hdr = "     " + "".join(str((x // st) % 10) for x in range(x0, x1, st))
    print(hdr)
    for y in range(y0, y1, st):
        print("%5d" % y + "".join(ch(x, y) for x in range(x0, x1, st)))


show(0, 260, 470, 770)
print()
show(250, 520, 720, 1040)
