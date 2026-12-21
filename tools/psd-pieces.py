#!/usr/bin/env python
# Tile selected PSD layers as standalone renders on a checkerboard, so each piece's
# own contribution is visible (no page background behind it).
import sys
from PIL import Image, ImageDraw, ImageFont
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
OUT = r"D:\shelem\docs\screens\psd-pieces.png"
NAMES = sys.argv[1].split(",") if len(sys.argv) > 1 else [
    "Layer 1", "Layer 25", "Layer 26", "Layer 27", "Layer 28"]
SCALE = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5

psd = PSDImage.open(PSD)
by_name = {}
for l in psd.descendants():
    by_name[l.name] = l

W = int(psd.width * SCALE)
tiles = []
font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 18)
for name in NAMES:
    l = by_name.get(name)
    if l is None:
        print("missing", name)
        continue
    canvas = Image.new("RGBA", (psd.width, psd.height), (0, 0, 0, 0))
    piece = l.composite()
    canvas.alpha_composite(piece, dest=(l.offset[0], l.offset[1]) if piece.size != (psd.width, psd.height) else (0, 0))
    x0, y0, x1, y1 = l.bbox
    crop = canvas.crop((max(0, x0 - 6), max(0, y0 - 6), min(psd.width, x1 + 6), min(psd.height, y1 + 6)))
    crop = crop.resize((int(crop.width * SCALE), int(crop.height * SCALE)), Image.LANCZOS)
    tiles.append((name, crop))
    print("%-10s bbox=%s piece=%s" % (name, l.bbox, piece.size))

pad, label_h = 10, 24
total_w = sum(t[1].width for t in tiles) + pad * (len(tiles) + 1)
total_h = max(t[1].height for t in tiles) + label_h + pad * 2
sheet = Image.new("RGB", (total_w, total_h), (18, 18, 20))
# checkerboard
d = ImageDraw.Draw(sheet)
for ty in range(0, total_h, 16):
    for tx in range(0, total_w, 16):
        if (tx // 16 + ty // 16) % 2 == 0:
            d.rectangle([tx, ty, tx + 15, ty + 15], fill=(38, 38, 42))
x = pad
for name, tile in tiles:
    sheet.paste(tile, (x, pad + label_h), tile)
    d.text((x, pad + 2), "%s  %dx%d" % (name, tile.width, tile.height), fill=(255, 226, 130), font=font)
    x += tile.width + pad
sheet.save(OUT)
print("wrote", OUT, sheet.size)
