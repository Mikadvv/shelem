#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Overlay a labelled fractional grid on a design sheet or a screenshot crop.

    python tools/grid.py <image> <out.png> [--step .05] [--scale 1.5]

Every line is a fraction of the image's width/height, labelled on the top and
left edges, so a layout can be read off the picture in the same units the CSS
uses (`calc(var(--g) * f)`). Horizontal rulers are cyan, vertical ones magenta;
the 0.5 lines are brighter.
"""
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from PIL import Image, ImageDraw, ImageFont

args = [a for a in sys.argv[1:] if not a.startswith("--")]
opts = {a.split("=")[0]: a.split("=")[1] for a in sys.argv[1:] if a.startswith("--") and "=" in a}
src, out = args[0], args[1]
step = float(opts.get("--step", "0.05"))
scale = float(opts.get("--scale", "1"))

im = Image.open(src).convert("RGB")
if scale != 1:
    im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
W, H = im.size
d = ImageDraw.Draw(im, "RGBA")
try:
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", max(10, int(H / 90)))
except Exception:
    font = ImageFont.load_default()

n = int(round(1.0 / step))
for i in range(1, n):
    f = i * step
    x = int(round(f * W))
    y = int(round(f * H))
    major = abs(f - 0.5) < 1e-9 or abs(f - round(f, 1)) < 1e-9 and abs((f * 10) % 2) < 1e-9
    col = (255, 90, 190, 190) if major else (255, 90, 190, 90)
    d.line([x, 0, x, H], fill=col)
    d.text((x + 2, 2), "%.2f" % f, font=font, fill=(255, 120, 200))
    col = (60, 230, 255, 190) if major else (60, 230, 255, 90)
    d.line([0, y, W, y], fill=col)
    d.text((2, y + 1), "%.2f" % f, font=font, fill=(120, 235, 255))
d.rectangle([0, 0, W - 1, H - 1], outline=(255, 255, 255), width=1)
im.save(out)
print("%s -> %s  %dx%d  step %.3f" % (src, out, W, H, step))
