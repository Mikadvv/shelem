# -*- coding: utf-8 -*-
"""Build a content-free stone plate for the lobby (sheet 8).

The lobby is rebuilt as: stone plate fills the screen, and every UI element is
the exact sheet cut placed back at its sheet fractions.  The plate therefore has
to be pure ground - no baked button, no baked text, no sheet border ornament -
and it must match the tone of the ground inside those cuts, otherwise every cut
shows as a rectangle.

Method: the sheet has one broad band of plain ground (between the quick tiles
and the bottom bar).  Its grain is cut into small tiles which are shuffled with
random flips to fill the canvas; a shuffled mosaic has no tiling period to
detect, only the stone's own statistics.  The result is then lit with the
sheet's own smoothed luminance, so the large-scale shading and vignette stay.

Usage: python tools/plate8.py
"""
import os
import random
import numpy as np
from PIL import Image, ImageFilter

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (8).png'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-h'
W, H = 756, 1344
BAND = (0, 1163, 756, 1207)          # plain ground between tiles and the bar
T = 44                                # mosaic tile

src = Image.open(SHEET).convert('RGB')
img = np.asarray(src).astype(np.float32)
assert img.shape[:2] == (H, W), img.shape

band = np.asarray(src.crop(BAND)).astype(np.float32)
ground_col = np.median(band.reshape(-1, 3), axis=0)
print('band %s  rgb median %s  shape %s' % (BAND, ground_col.round(1), band.shape))

# grain only: the band still carries a slight tonal drift, and a drift that
# repeats every tile edge is exactly what makes a mosaic visible.
lowb = np.asarray(Image.fromarray(band.astype(np.uint8)).filter(
    ImageFilter.GaussianBlur(18))).astype(np.float32)
grain = band - lowb
grain += ground_col - grain.mean(axis=(0, 1), keepdims=True)

# --- variants of every tile: 4 flips x a small brightness nudge -------------
tiles = []
th, tw = T, T
for y in range(0, grain.shape[0] - th + 1, th):
    for x in range(0, grain.shape[1] - tw + 1, tw):
        base = grain[y:y + th, x:x + tw]
        for f in range(4):
            t = base
            if f & 1:
                t = t[:, ::-1]
            if f & 2:
                t = t[::-1]
            tiles.append(t)
print('%d tile variants' % len(tiles))

rng = random.Random(20261212)
plate = np.zeros((H, W, 3), np.float32)
ny, nx = H // th + 1, W // tw + 1
for j in range(ny):
    for i in range(nx):
        t = tiles[rng.randrange(len(tiles))] + rng.uniform(-1.6, 1.6)
        y, x = j * th, i * tw
        y2, x2 = min(y + th, H), min(x + tw, W)
        plate[y:y2, x:x2] = t[:y2 - y, :x2 - x]

# a 2px feather over the tile joins hides the seams the shuffle leaves behind
plate = np.asarray(Image.fromarray(np.clip(plate, 0, 255).astype(np.uint8))
                   .filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)

# --- light it with the sheet's own large-scale shading ---------------------
# Measured first: the sheet's ground has no vignette worth reproducing (the
# band's median and the corners' differ by less than the grain itself), and
# every attempt to carry the shading across painted the buttons' blurred
# silhouettes into the plate.  Uniform stone is the honest answer.
grey = np.asarray(src.convert('L'), dtype=np.float32)
print('ground tone corner/bottom/centre %.1f %.1f %.1f'
      % (grey[30:90, 30:90].mean(), grey[1163:1207].mean(), grey[930:960, 40:70].mean()))

# a soft vignette, because a phone screen's ground is never flat: it keeps the
# plate from reading as a swatch of noise and hides the mosaic's own edges
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
plate = plate * (1.0 - 0.10 * np.clip(r / 1.35, 0, 1) ** 2)[:, :, None]
plate = np.clip(plate, 0, 255).astype(np.uint8)

Image.fromarray(plate).save(os.path.join(OUT, 'h-plate.png'))
print('plate median', np.median(plate.reshape(-1, 3), axis=0))

# --- proof sheet: sheet | plate | plate with the cuts restored -------------
boxes = {}
for line in open(os.path.join(OUT, 'kit8.txt'), encoding='utf-8'):
    parts = line.split()
    if len(parts) < 4:
        continue
    try:
        l, t, w_, h_ = float(parts[-4]), float(parts[-3]), float(parts[-2]), float(parts[-1])
    except ValueError:
        continue
    boxes[parts[0]] = (int(round(l * W)), int(round(t * H)),
                       int(round((l + w_) * W)), int(round((t + h_) * H)))
comp = Image.fromarray(plate).copy()
for name, box in boxes.items():
    p = os.path.join(OUT, name)
    if name == 'h-ground.png' or not os.path.exists(p):
        continue
    comp.paste(Image.open(p).convert('RGBA'), box[:2])
proof = Image.new('RGB', (W * 3 + 24, H), (20, 20, 20))
proof.paste(src, (0, 0))
proof.paste(Image.fromarray(plate), (W + 12, 0))
proof.paste(comp.convert('RGB'), (W * 2 + 24, 0))
proof.save(os.path.join(OUT, 'h-plate-proof.png'))
print('proof ->', os.path.join(OUT, 'h-plate-proof.png'))