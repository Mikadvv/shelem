# -*- coding: utf-8 -*-
"""Contact sheet of candidate panel / plate / button layers for the in-game
dialogs (bid sheet, end panel, gift/say sheets)."""
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"D:\shelem\backend\cmd\play\web\assets"
OUT = r"D:\shelem\.psd-new\cand-contact.png"

names = [
    "ui-t/t-info-card.png", "ui/t-info-card.png", "ui/panel-tall.png",
    "ui/panel-sm-a.png", "ui/panel-sm-b.png", "ui/frame-plate-green.png",
    "ui/frame-title.png", "ui/ribbon-lg.png", "ui/ribbon-sm.png",
    "ui/ribbon-gold.png", "ui/plate-hokm.png", "ui/plate-predict.png",
    "ui/plate-cup.png", "ui/plate-select.png", "ui/felt-oval.png",
    "ui/card-tray.png", "ui/btn-pass.png", "ui/btn-offer.png",
    "ui/btn-ready.png", "ui/btn-cancel.png", "ui/btn-invite.png",
    "gem/btn-gold.png", "gem/btn-green.png", "gem/btn-red.png",
    "gem/btn-blue.png", "gem/orn-plate.png", "gem/orn-plate-tall.png",
    "gem/orn-button.png", "gem/orn-button2.png", "gem/orn-banner.png",
    "gem/e-ribbon.png", "gem/e-banner-green.png", "ui-h/h-plate.png",
    "ui-miz/mz-plaque.png", "ui-s/s-tog.png", "ui/p-plaque-green.png",
    "ui/p-title-plate.png", "ui/p-cartouche.png", "ui/p-ribbon-sm.png",
]

CELL = 300
PAD = 26
TRY = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 15)
cols = 5
rows = (len(names) + cols - 1) // cols
sheet = Image.new("RGB", (cols * CELL, rows * (CELL + 22)), (26, 28, 34))
d = ImageDraw.Draw(sheet)
for i, n in enumerate(names):
    p = os.path.join(BASE, n.replace("/", os.sep))
    cx, cy = (i % cols) * CELL, (i // cols) * (CELL + 22)
    d.rectangle([cx, cy, cx + CELL - 1, cy + CELL + 21], outline=(60, 64, 74))
    d.text((cx + 6, cy + CELL + 3), n, font=TRY, fill=(235, 210, 150))
    if not os.path.exists(p):
        d.text((cx + 6, cy + 6), "MISSING", font=TRY, fill=(255, 90, 90))
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    k = min((CELL - 2 * PAD) / w, (CELL - 2 * PAD) / h, 3.0)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    x = cx + (CELL - im.size[0]) // 2
    y = cy + (CELL - im.size[1]) // 2
    sheet.paste(im, (x, y), im)
    d.text((cx + 6, cy + 6), f"{w}x{h}", font=TRY, fill=(150, 220, 190))

sheet.save(OUT)
print("wrote", OUT, sheet.size, len(names), "items")
