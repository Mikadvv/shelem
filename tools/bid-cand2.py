# -*- coding: utf-8 -*-
"""Sliced contact sheet: filename drawn ABOVE each image (unambiguous), checkerboard, chosen zoom."""
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"D:\shelem\backend\cmd\play\web\assets"
OUTDIR = r"D:\shelem\.psd-new"
TAG = "cand2"

names = [
    "gem/bar-green.png", "ui/bar-green-sm.png",
    "gem/orn-button2.png", "gem/orn-round.png",
    "gem/orn-medallion.png", "ui/p-dial.png",
    "ui/panel-sm-b.png", "gem/orn-plate-tall.png",
    "ui/plate-turn.png", "ui/plate-turn2.png",
    "gem/orn-banner.png", "ui/p-plaque-green.png",
]

ZOOM = 3.0
COLS = 2
PAD = 10
LBL = 20
PER_SLICE = 4
F = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 16)

imgs = []
for n in names:
    p = os.path.join(BASE, n.replace("/", os.sep))
    if not os.path.exists(p):
        imgs.append((n, None, 0, 0))
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    z = min(ZOOM, 950.0 / w)
    im2 = im.resize((max(1, int(w * z)), max(1, int(h * z))), Image.LANCZOS)
    imgs.append((n, im2, w, h))

for si in range(0, len(imgs), PER_SLICE):
    chunk = imgs[si:si + PER_SLICE]
    cell_h = max([c[1].size[1] for c in chunk if c[1]] + [10])
    row_h = cell_h + LBL + PAD * 2
    rows = (len(chunk) + COLS - 1) // COLS
    sheet = Image.new("RGB", (700 * COLS, row_h * rows), (30, 32, 38))
    d = ImageDraw.Draw(sheet)
    for yy in range(0, sheet.size[1], 16):
        for xx in range(0, sheet.size[0], 16):
            if (xx // 16 + yy // 16) % 2:
                d.rectangle([xx, yy, xx + 15, yy + 15], fill=(46, 48, 56))
    for i, (n, im, w, h) in enumerate(chunk):
        cx = (i % COLS) * 700
        cy = (i // COLS) * row_h
        d.text((cx + PAD, cy + PAD), "%s  %dx%d" % (n, w, h), font=F, fill=(240, 214, 150))
        if im is None:
            d.text((cx + PAD, cy + PAD + LBL + 8), "MISSING", font=F, fill=(255, 90, 90))
        else:
            sheet.paste(im, (cx + PAD, cy + PAD + LBL), im)
    out = os.path.join(OUTDIR, "%s-%d.png" % (TAG, si // PER_SLICE + 1))
    sheet.save(out)
    print("wrote", out, sheet.size)
