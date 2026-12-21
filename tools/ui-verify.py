# -*- coding: utf-8 -*-
"""Build verification sheets straight from the cut PNG files.

Each tile shows the file it came from: the label is drawn INSIDE the tile on a
solid bar, directly above the artwork, so the label/image pairing is guaranteed
by construction (unlike a hand-arranged contact sheet).

Usage: python tools/ui-verify.py [glob-substring ...]
Writes docs/screens/ui-verify-<n>.png
"""
import os, sys, glob
from PIL import Image, ImageDraw

OUT = r"D:\shelem\backend\cmd\play\web\assets\ui"
SCREENS = r"D:\shelem\docs\screens"

COLS, ROWS = 4, 6
TW, TH = 250, 215
IMG_H = TH - 26


def main():
    tok = sys.argv[1:]
    files = sorted(glob.glob(os.path.join(OUT, "*.png")))
    if tok:
        files = [f for f in files if any(t in os.path.basename(f) for t in tok)]
    if not files:
        print("no files")
        return
    per = COLS * ROWS
    pages = (len(files) + per - 1) // per
    for p in range(pages):
        chunk = files[p * per:(p + 1) * per]
        sheet = Image.new("RGB", (COLS * TW, ROWS * TH), (6, 26, 21))
        d = ImageDraw.Draw(sheet)
        for i, path in enumerate(chunk):
            cx, cy = (i % COLS) * TW, (i // COLS) * TH
            label = os.path.basename(path)
            d.rectangle([cx, cy, cx + TW - 1, cy + 23], fill=(18, 52, 42))
            d.text((cx + 5, cy + 6), label, fill=(250, 232, 170))
            im = Image.open(path).convert("RGBA")
            k = min((TW - 14) / im.width, IMG_H / im.height)
            t = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))),
                          Image.LANCZOS)
            bx = cx + (TW - t.width) // 2
            by = cy + 26 + (IMG_H - t.height) // 2
            sheet.paste(t, (bx, by), t)
            d.rectangle([cx, cy, cx + TW - 1, cy + TH - 1], outline=(30, 80, 64))
            d.text((cx + 5, cy + 26), "%d  %dx%d" % (p * per + i + 1, im.width, im.height),
                   fill=(120, 170, 150))
        out = os.path.join(SCREENS, "ui-verify-%d.png" % (p + 1))
        sheet.save(out)
        print("%d files -> %s %s" % (len(chunk), out, sheet.size))


if __name__ == "__main__":
    main()
