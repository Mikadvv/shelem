# -*- coding: utf-8 -*-
"""Zoomed contact sheet (3x) of every button-ish layer, to read the baked text."""
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"D:\shelem\backend\cmd\play\web\assets"
OUT = r"D:\shelem\.psd-new\btn-contact.png"

names = [
    "ui-t/t-btn-pass.png", "ui-t/t-btn-hokm.png", "ui/btn-pass.png",
    "ui/btn-ready.png", "ui/btn-offer.png", "ui/btn-cancel.png",
    "ui/btn-invite.png", "ui/btn-gift-send.png", "ui/btn-searching.png",
    "ui/p-btn-gold.png", "ui/p-btn-ready.png", "ui/p-btn-red.png",
    "ui/p-btn-google.png", "ui/p-btn-gold-2.png",
    "gem/btn-gold.png", "gem/btn-green.png", "gem/btn-red.png", "gem/btn-blue.png",
    "ui/plate-predict.png", "ui/plate-hokm.png", "ui/plate-select.png",
    "ui/plate-private.png", "ui/plate-turn.png", "ui/plate-turn2.png",
    "ui/p-plaque-green.png", "ui/p-plaque-turn.png", "ui/p-plaque-hokm.png",
    "ui/p-ribbon-sm.png", "ui/ribbon-sm.png", "ui/p-title-plate.png",
]

CELL_H = 120
TRY = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 15)
sheet = Image.new("RGB", (1400, len(names) * (CELL_H + 20)), (26, 28, 34))
d = ImageDraw.Draw(sheet)
y = 0
for n in names:
    p = os.path.join(BASE, n.replace("/", os.sep))
    d.rectangle([0, y, 1399, y + CELL_H + 19], outline=(60, 64, 74))
    d.text((6, y + CELL_H + 2), n, font=TRY, fill=(235, 210, 150))
    if not os.path.exists(p):
        d.text((6, y + 6), "MISSING", font=TRY, fill=(255, 90, 90))
        y += CELL_H + 20
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    k = min(1200.0 / w, (CELL_H - 10.0) / h, 4.0)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    sheet.paste(im, (190, y + (CELL_H - im.size[1]) // 2), im)
    d.text((6, y + 6), f"{w}x{h}  x{k:.2f}", font=TRY, fill=(150, 220, 190))
    y += CELL_H + 20
sheet.save(OUT)
print("wrote", OUT, sheet.size)
