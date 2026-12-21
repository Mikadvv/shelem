# -*- coding: utf-8 -*-
"""Clean the lobby kit plate.

Erases the four example content panels from the owner's lobby sheet so the
stone ground can serve as the fixed background.

Method per hole: paste a large mirrored ground donor from a blank band of the
same sheet (feathered rim), then blur that rectangle at a long wavelength so no
panel silhouette survives.  Nothing outside the holes is touched, so the
medallion, bars, top icons, wheel, gift tile, quick tiles and bottom nav stay
pixel-identical to the owner's design.

Usage: python tools/clean-plate8.py
"""
import os
from PIL import Image, ImageFilter

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (8).png'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-h\h-plate.png'

HOLES = [
    (56, 334, 696, 540),
    (56, 506, 698, 710),
    (62, 672, 694, 876),
    (262, 864, 664, 1032),
]
DONOR = (40, 148, 756, 336)


def fill(plate, x0, y0, x1, y1, donor, flip):
    w, h = x1 - x0, y1 - y0
    dw, dh = donor.size
    sx = max(0, (dw - w) // 2)
    sy = ((y0 * 5) % max(1, dh - h)) if dh > h else 0
    patch = donor.crop((sx, sy, sx + w, sy + h))
    if flip:
        patch = patch.transpose(Image.FLIP_LEFT_RIGHT)
    if patch.size != (w, h):
        patch = patch.resize((w, h), Image.LANCZOS)
    m = Image.new('L', (w, h), 0)
    m.paste(Image.new('L', (max(1, w - 60), max(1, h - 60)), 255), (30, 30))
    m = m.filter(ImageFilter.GaussianBlur(15))
    plate.paste(patch, (x0, y0), m)
    box = (x0, y0, x1, y1)
    zone = plate.crop(box)
    smooth = zone.filter(ImageFilter.GaussianBlur(30))
    zm = Image.new('L', (w, h), 0)
    zm.paste(Image.new('L', (max(1, w - 30), max(1, h - 30)), 255), (15, 15))
    zm = zm.filter(ImageFilter.GaussianBlur(11))
    plate.paste(Image.composite(smooth, zone, zm), (x0, y0))


def main():
    img = Image.open(SHEET).convert('RGB')
    W, H = img.size
    donor = img.crop(DONOR)
    plate = img.copy()
    for i, (x0, y0, x1, y1) in enumerate(HOLES):
        fill(plate, x0, y0, x1, y1, donor, flip=bool(i % 2))
    plate.save(OUT)
    print('wrote', OUT, plate.size)

    cmp = Image.new('RGB', (W // 2 * 2 + 8, H // 2), (20, 20, 20))
    cmp.paste(img.resize((W // 2, H // 2), Image.LANCZOS), (0, 0))
    cmp.paste(plate.resize((W // 2, H // 2), Image.LANCZOS), (W // 2 + 8, 0))
    p = os.path.join(os.path.dirname(OUT), 'h-plate-vs-sheet.png')
    cmp.save(p)
    print('wrote', p, cmp.size)


main()