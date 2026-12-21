# -*- coding: utf-8 -*-
"""Overlay a coordinate ruler on a sheet and slice it into readable tiles.

Writes <outdir>/<tag>-y<y0>.png tiles at native scale: grid every 50px, axis
labels every 100px in SHEET coordinates, so crops can be named by eye.

Usage: python tools/ui-grid.py [tag=]file.png tileH
"""
import os, sys
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\docs\screens"
STRIP = 18


def main():
    args = sys.argv[1:]
    tag, tile_h = None, 512
    path = None
    for a in args:
        if a.isdigit():
            tile_h = int(a)
        elif "=" in a:
            tag, path = a.split("=", 1)
        else:
            path = a
    if tag is None:
        tag = os.path.splitext(os.path.basename(path))[0][-12:]
    im = Image.open(os.path.join(SRC, path)).convert("RGB")
    W, H = im.size
    grid = im.copy()
    d = ImageDraw.Draw(grid, "RGBA")
    for x in range(0, W, 50):
        c = (255, 220, 120, 110) if x % 100 == 0 else (255, 255, 255, 45)
        d.line([x, 0, x, H], fill=c, width=1)
    for y in range(0, H, 50):
        c = (255, 220, 120, 110) if y % 100 == 0 else (255, 255, 255, 45)
        d.line([0, y, W, y], fill=c, width=1)
    for y0 in range(0, H, tile_h):
        y1 = min(H, y0 + tile_h)
        t = grid.crop((0, y0, W, y1)).convert("RGB")
        c = Image.new("RGB", (W + STRIP, t.height + STRIP), (10, 12, 16))
        c.paste(t, (STRIP, STRIP))
        dc = ImageDraw.Draw(c)
        for x in range(0, W, 100):
            dc.text((STRIP + x + 2, 4), str(x), fill=(255, 225, 130))
            dc.line([STRIP + x, STRIP, STRIP + x, STRIP + 6], fill=(255, 225, 130))
        for y in range(y0, y1, 100):
            dc.text((2, STRIP + (y - y0) + 2), str(y), fill=(150, 230, 190))
            dc.line([STRIP, STRIP + (y - y0), STRIP + 6, STRIP + (y - y0)], fill=(150, 230, 190))
        out = os.path.join(OUT, "%s-y%d.jpg" % (tag, y0))
        c.save(out, quality=80, optimize=True)
        print("%s  sheet=%dx%d  tile y %d..%d" % (out, W, H, y0, y1))


if __name__ == "__main__":
    main()
