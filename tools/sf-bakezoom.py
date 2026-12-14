# -*- coding: utf-8 -*-
"""Zoom the two regions his frame.png bakes in, on a checkerboard so alpha reads."""
import numpy as np
from PIL import Image

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
im = Image.open(SRC).convert("RGBA")

def checker(w, h, s=8):
    a = np.zeros((h, w, 3), np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    a[...] = np.where(((yy // s + xx // s) % 2)[..., None], 90, 140)
    return Image.fromarray(a)

R = {"badge_gold": (370, 510, 580, 660), "star_gold": (420, 905, 640, 1000),
     "badge_silver": (930, 510, 1140, 660), "star_silver": (995, 905, 1215, 1000)}
tiles = []
for k, (x0, y0, x1, y1) in R.items():
    c = im.crop((x0, y0, x1, y1))
    bg = checker(c.width, c.height)
    bg.paste(c, (0, 0), c)
    tiles.append((k, bg.resize((c.width * 4, c.height * 4), Image.NEAREST)))
W = max(t[1].width for t in tiles)
H = sum(t[1].height for t in tiles) + 8 * len(tiles)
sheet = Image.new("RGB", (W, H), (255, 255, 255))
y = 0
from PIL import ImageDraw
d = ImageDraw.Draw(sheet)
for k, t in tiles:
    d.text((4, y + 2), k, fill=(0, 0, 0))
    sheet.paste(t, (0, y + 14))
    y += t.height + 8
sheet.save("D:\\shelem\\.psd-new\\sf-badbake.png")
print("->", "D:\\shelem\\.psd-new\\sf-badbake.png", sheet.size)
