# -*- coding: utf-8 -*-
"""Measure the bid sheet precisely: outer frame, header band, body, stepper, buttons."""
import os
from PIL import Image
import numpy as np

D = "D:\\shelem\\docs\\screens\\reference"
OUT = "D:\\shelem\\.psd-new"

def load(n):
    return np.asarray(Image.open(os.path.join(D, n)).convert("RGB")).astype(np.int16)

def hprofile(a, y, x0=0, x1=None, label=""):
    x1 = x1 or a.shape[1]
    row = a[y, x0:x1]
    print("  y=%4d %s" % (y, label))
    prev = None; s = x0
    for i, c in enumerate(row):
        k = (c[0] // 26, c[1] // 26, c[2] // 26)
        if prev is None:
            prev = k; s = x0 + i
        elif k != prev:
            if x0 + i - s >= 5:
                print("      x %4d..%4d  %s" % (s, x0 + i - 1, tuple(int(v) for v in a[y, (s + x0 + i - 1) // 2])))
            s = x0 + i; prev = k
    print("      x %4d..%4d  %s" % (s, x1 - 1, tuple(int(v) for v in a[y, (s + x1 - 1) // 2])))

def vprofile(a, x, y0, y1, label=""):
    print("  x=%4d %s" % (x, label))
    prev = None; s = y0
    for y in range(y0, y1):
        c = a[y, x]
        k = (c[0] // 26, c[1] // 26, c[2] // 26)
        if prev is None:
            prev = k; s = y0
        elif k != prev:
            if y - s >= 4:
                print("      y %4d..%4d  %s" % (s, y - 1, tuple(int(v) for v in a[(s + y - 1) // 2, x])))
            s = y; prev = k
    print("      y %4d..%4d  %s" % (s, y1 - 1, tuple(int(v) for v in a[(s + y1 - 1) // 2, x])))

a = load("03-auction-150.png")
print("=== 03-auction-150.png  1080x2400 ===")
print("\n-- outer frame: vertical scan x=10 and x=40, y 700..1700")
vprofile(a, 10, 700, 1700, "outside->inside")
vprofile(a, 40, 700, 1700, "just inside frame")
print("\n-- horizontal scans")
hprofile(a, 900, 0, 1080, "body near top (paragraph area)")
hprofile(a, 1240, 0, 1080, "stepper centre row")
hprofile(a, 1470, 0, 1080, "button row")
hprofile(a, 1560, 0, 1080, "below buttons")
print("\n-- vertical scan x=540 through the whole dialog")
vprofile(a, 540, 700, 1700, "centre column")
print("\n-- vertical scan x=200 (through disc, gold pill)")
vprofile(a, 200, 1150, 1600, "left column")

print("\n=== exact colours ===")
def s(tag, x, y):
    print("  %-26s (%4d,%4d) = %s" % (tag, x, y, tuple(int(v) for v in a[y, x])))
s("header band (mid)", 150, 880)
s("header band (right)", 1000, 880)
s("header band top edge", 540, 818)
s("header text glyph", 760, 880)
s("body bg", 120, 1050)
s("body bg low", 120, 1350)
s("paragraph white", 540, 990)
s("last-score grey", 540, 1100)
s("disc dark interior", 150, 1245)
s("amber minus circle", 350, 1245)
s("cartouche fill", 620, 1180)
s("cartouche gold value", 700, 1245)
s("green plus circle", 1020, 1230)
s("green plus glyph", 1030, 1235)
s("button gold pill", 200, 1450)
s("button gold pill 2", 400, 1490)
s("button green pill", 620, 1470)
s("button green pill 2", 900, 1450)
