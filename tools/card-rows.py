# -*- coding: utf-8 -*-
"""Row-strip identity check for the new card sheets.

Cuts each row of a sheet into a horizontal strip (keeping columns side by side, as
on the sheet) so a single small image proves the row's suit and its left-to-right
rank order. Label is drawn ABOVE each tile. Keeps files < 1 MB.

Usage: python tools/card-rows.py <sheet-key> [row-index ...]
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\docs\screens"
SHEETS = {
    "gg6d": "Gemini_Generated_Image_gg6drpgg6drpgg6d.png",
    "gA":   "Gemini_Generated_Image.png",
    "gB":   "Gemini_Generated_Image (1).png",
}
CROPS = os.path.join(OUT, "cards-inv-%s.json")


def rows_of(boxes, tol=None):
    """Group boxes into rows by their y0, left-to-right inside each row."""
    boxes = sorted(boxes, key=lambda b: (b[1], b[0]))
    rows, cur = [], [boxes[0]]
    for b in boxes[1:]:
        ref = cur[0]
        if abs(b[1] - ref[1]) <= 20:
            cur.append(b)
        else:
            rows.append(sorted(cur, key=lambda z: z[0])); cur = [b]
    rows.append(sorted(cur, key=lambda z: z[0]))
    return rows


def main():
    key = sys.argv[1]
    want = [int(v) for v in sys.argv[2:]]
    boxes = json.load(open(CROPS % key, encoding="utf-8"))
    im = Image.open(os.path.join(SRC, SHEETS[key])).convert("RGB")
    rows = rows_of(boxes)
    for ri, row in enumerate(rows):
        if want and ri not in want:
            continue
        M = 3
        x0 = max(0, min(b[0] for b in row) - M)
        x1 = min(im.width, max(b[2] for b in row) + 1 + M)
        y0 = max(0, min(b[1] for b in row) - M)
        y1 = min(im.height, max(b[3] for b in row) + 1 + M)
        strip = im.crop((x0, y0, x1, y1))
        S = 34
        c = Image.new("RGB", (strip.width, strip.height + S), (10, 14, 20))
        c.paste(strip, (0, S))
        d = ImageDraw.Draw(c)
        for b in row:
            d.rectangle([b[0] - x0, (b[1] - y0) + S, b[2] - x0, (b[3] - y0) + S],
                        outline=(255, 220, 90), width=1)
            d.text((b[0] - x0 + 3, (b[1] - y0) + S + 2), "x%d" % b[0], fill=(255, 90, 90))
            d.line([b[0] - x0, 0, b[0] - x0, S], fill=(60, 80, 90))
            d.text((b[0] - x0 + 3, 3), "x%d y%d" % (b[0], b[1]), fill=(255, 230, 160))
        out = os.path.join(OUT, "cards-row-%s-r%02d.jpg" % (key, ri))
        c.save(out, quality=80, optimize=True)
        print("row %d  %s  %s  %.0f KB" % (ri, out, c.size, os.path.getsize(out) / 1024.0))


if __name__ == "__main__":
    main()
