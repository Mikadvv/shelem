# -*- coding: utf-8 -*-
"""Zoom plates of sheet 9's details, scaled up for visual inspection."""
import os
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-s'
if not os.path.isdir(OUT):
    os.makedirs(OUT)
im = Image.open(SHEET).convert('RGBA')


def tile(size, zoom):
    return Image.new('RGBA', size, (255, 0, 255, 255))


# detail A: top-right corner of each panel (notch + capsule + button)
boxes = [(440, 396, 690, 590), (440, 623, 690, 817), (440, 851, 690, 1045), (440, 1079, 690, 1273)]
tiles = [im.crop(b) for b in boxes]
zoom = 2
w = sum(t.width for t in tiles) * zoom
h = max(t.height for t in tiles) * zoom
sheetA = Image.new('RGBA', (w, h), (30, 30, 30, 255))
x = 0
for t in tiles:
    t = t.resize((t.width * zoom, t.height * zoom), Image.NEAREST)
    sheetA.paste(t, (x, 0), t)
    x += t.width
sheetA.convert('RGB').save(os.path.join(OUT, '_zoom-notch.png'))

# detail B: left trays + coin glyphs of rows 1 and 3
boxes = [(70, 430, 480, 600), (70, 880, 480, 1050)]
tiles = [im.crop(b) for b in boxes]
zoom = 2
w = max(t.width for t in tiles) * zoom
h = sum(t.height for t in tiles) * zoom
sheetB = Image.new('RGBA', (w, h), (30, 30, 30, 255))
y = 0
for t in tiles:
    t = t.resize((t.width * zoom, t.height * zoom), Image.NEAREST)
    sheetB.paste(t, (0, y), t)
    y += t.height
sheetB.convert('RGB').save(os.path.join(OUT, '_zoom-trays.png'))

# detail C: toggle + pills
t = im.crop((70, 175, 680, 370))
t = t.resize((t.width * 2, t.height * 2), Image.LANCZOS)
bg = Image.new('RGBA', t.size, (245, 240, 234, 255))
bg.paste(t, (0, 0), t)
bg.convert('RGB').save(os.path.join(OUT, '_zoom-top.png'))
print('wrote', OUT)
