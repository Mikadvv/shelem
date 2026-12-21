# -*- coding: utf-8 -*-
"""Build docs/screens/cards-sheets-montage.jpg: the three new card sheets, dark-
backed and labelled, in one image the main agent can open to see the originals.

Usage: python tools/card-sheets-montage.py
"""
import os
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\docs\screens\cards-sheets-montage.jpg"

SHEETS = [
    ("gB  Gemini_Generated_Image (1).png  1344x756  full 52 + jokers + 2 backs + 2nd A-spade",
     "Gemini_Generated_Image (1).png"),
    ("gg6d  Gemini_Generated_Image_gg6drpgg6drpgg6d.png  1152x864  hearts/diamonds/clubs/spades A K Q J 10 9 + jokers + backs + ornate A-spade",
     "Gemini_Generated_Image_gg6drpgg6drpgg6d.png"),
    ("gA  Gemini_Generated_Image.png  1344x756  ranks 8 7 6 5 4 3 2 x 4 suits (duplicate rendition of gB rows 6..12)",
     "Gemini_Generated_Image.png"),
]

SCALE = 0.45
PAD, BAR = 12, 26


def main():
    rows = []
    for label, fn in SHEETS:
        im = Image.open(os.path.join(SRC, fn)).convert("RGBA")
        bg = Image.new("RGB", im.size, (14, 18, 24))
        bg.paste(im, (0, 0), im)
        t = bg.resize((int(im.width * SCALE), int(im.height * SCALE)), Image.LANCZOS)
        rows.append((label, t))
    W = max(t.width for _, t in rows) + 2 * PAD
    H = sum(BAR + t.height + PAD for _, t in rows) + PAD
    sheet = Image.new("RGB", (W, H), (6, 10, 14))
    d = ImageDraw.Draw(sheet)
    y = PAD
    for label, t in rows:
        d.text((PAD, y + 5), label, fill=(255, 232, 170))
        y += BAR
        sheet.paste(t, (PAD, y))
        d.rectangle([PAD - 1, y - 1, PAD + t.width, y + t.height], outline=(40, 90, 76))
        y += t.height + PAD
    sheet.save(OUT, quality=82, optimize=True)
    print("%s  %s  %.0f KB" % (OUT, sheet.size, os.path.getsize(OUT) / 1024.0))


if __name__ == "__main__":
    main()
