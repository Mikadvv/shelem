# -*- coding: utf-8 -*-
"""Ground sanity: list the style folder, and compare mean luma / samples of
the sheet, the ground art we copied, and our rendered app."""
from PIL import Image
import os

D = r"D:\shelem\استایل جدید"
U = r"D:\shelem\backend\cmd\play\web\assets\ui-t"


def stats(p, samples=()):
    im = Image.open(p).convert("RGB")
    im2 = im.resize((64, 114), Image.LANCZOS)
    px = list(im2.getdata())
    mean = sum((r + g + b) / 3.0 for r, g, b in px) / len(px)
    corners = [im2.getpixel(p2) for p2 in ((4, 6), (59, 6), (4, 107), (59, 107), (32, 57))]
    print("%-42s %-11s mean_luma=%6.1f  corners=%s" % (os.path.basename(p), str(im.size), mean, corners))
    for (sx, sy) in samples:
        x = int(sx / 756.0 * im.size[0]); y = int(sy / 1344.0 * im.size[1])
        print("      sample sheet(%4d,%4d) -> %s" % (sx, sy, im.getpixel((x, y))))


S = [(30, 500), (700, 500), (378, 620), (200, 1200), (30, 60)]
stats(os.path.join(D, "Gemini_Generated_Image (7).png"), S)
for f in sorted(os.listdir(D)):
    p = os.path.join(D, f)
    if os.path.isfile(p) and f.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
        stats(p, S[:2])
for f in ("t-ground.jpg",):
    stats(os.path.join(U, f), S)
stats(r"D:\shelem\docs\screens\t-app.png", S)
