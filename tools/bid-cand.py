# -*- coding: utf-8 -*-
"""Label ABOVE each image (unambiguous), 3x zoom, checkerboard behind, for the bid-sheet candidates."""
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"D:\shelem\backend\cmd\play\web\assets"
OUT = r"D:\shelem\.psd-new\bid-cand.png"

names = [
    "gem/btn-green.png", "gem/btn-gold.png", "gem/btn-blue.png", "gem/btn-red.png",
    "gem/orn-plate-tall.png", "gem/orn-plate.png", "gem/orn-banner.png", "gem/bar-green.png",
    "ui/btn-pass.png", "ui/btn-offer.png", "ui/btn-ready.png", "ui/btn-searching.png",
    "ui/btn-cancel.png", "ui/p-btn-ready.png", "ui/p-btn-gold.png", "ui/p-btn-red.png",
    "ui/panel-tall.png", "ui/panel-sm-a.png", "ui/panel-sm-b.png",
    "ui/plate-predict.png", "ui/plate-hokm.png", "ui/p-plaque-hokm.png",
    "ui/p-plaque-lineup.png", "ui/p-plaque-green.png", "ui/plate-turn.png", "ui/plate-turn2.png",
    "ui-t/t-btn-pass.png", "ui-t/t-btn-hokm.png", "ui-t/t-info-card.png",
]

PAD = 12
LBL = 20
COLS = 2
CW = 700
ZOOM = 3.0
rows = []
cell_h = 0
for i, n in enumerate(names):
    p = os.path.join(BASE, n.replace("/", os.sep))
    if not os.path.exists(p):
        rows.append((n, None, 0, 0))
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    im = im.resize((max(1, int(w * ZOOM)), max(1, int(h * ZOOM))), Image.LANCZOS)
    rows.append((n, im, w, h))
    cell_h = max(cell_h, im.size[1])

cell_h = min(cell_h, 700)
row_h = cell_h + LBL + PAD * 2
sheet = Image.new("RGB", (CW * COLS, row_h * ((len(rows) + COLS - 1) // COLS)), (30, 32, 38))
d = ImageDraw.Draw(sheet)
F = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 15)
# checkerboard so alpha edges are visible
for yy in range(0, sheet.size[1], 16):
    for xx in range(0, sheet.size[0], 16):
        if (xx // 16 + yy // 16) % 2:
            d.rectangle([xx, yy, xx + 15, yy + 15], fill=(46, 48, 56))

for i, (n, im, w, h) in enumerate(rows):
    cx = (i % COLS) * CW
    cy = (i // COLS) * row_h
    d.text((cx + PAD, cy + PAD), "%s  %dx%d" % (n, w, h), font=F, fill=(240, 214, 150))
    if im is None:
        d.text((cx + PAD, cy + PAD + LBL + 10), "MISSING", font=F, fill=(255, 90, 90))
        continue
    sw, sh = im.size
    sheet.paste(im, (cx + PAD, cy + PAD + LBL), im)

sheet.save(OUT)
print("wrote", OUT, sheet.size)
