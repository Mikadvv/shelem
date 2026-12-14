# -*- coding: utf-8 -*-
"""Grid overview of the user's design sheets (D:\\shelem\\استایل جدید) so each screen can be identified."""
import os, glob
from PIL import Image, ImageDraw, ImageFont

SRC = "\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f"
SRC = os.path.join("D:\\shelem", SRC)
OUT = r"D:\shelem\.psd-new\sheets-overview.png"

files = sorted(glob.glob(os.path.join(SRC, "Gemini_Generated_Image*.png")))
F = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 14)
COLS = 5
PW = 300
cell_w = PW + 10
tiles = []
for p in files:
    im = Image.open(p).convert("RGB")
    w, h = im.size
    k = PW / float(w)
    im = im.resize((PW, max(1, int(h * k))), Image.LANCZOS)
    tiles.append((os.path.basename(p), im, w, h))

row_h = max(t[1].size[1] for t in tiles) + 26
rows = (len(tiles) + COLS - 1) // COLS
sheet = Image.new("RGB", (cell_w * COLS, row_h * rows), (24, 26, 30))
d = ImageDraw.Draw(sheet)
for i, (n, im, w, h) in enumerate(tiles):
    cx = (i % COLS) * cell_w + 5
    cy = (i // COLS) * row_h
    d.text((cx, cy), "%s %dx%d" % (n.replace("Gemini_Generated_Image", "G"), w, h), font=F, fill=(240, 214, 150))
    sheet.paste(im, (cx, cy + 22))
sheet.save(OUT)
print("wrote", OUT, sheet.size, len(tiles), "sheets")
for i, (n, im, w, h) in enumerate(tiles):
    print(i, n, w, h)
