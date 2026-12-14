"""Check the element crops: draw every box on the sheet and cut a contact sheet.

A mis-measured crop of an ornament is the kind of fault that only shows up as a
clipped corner on a phone, so it is worth one picture to be sure.
"""
import os
from PIL import Image, ImageDraw

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"
BOXES = [
    ("k-corner-tl",   30,  30, 290, 300),
    ("k-corner-tr",  570,  30, 840, 300),
    ("k-plaque",     210, 120, 650, 290),
    ("k-corner-b",    88, 312, 310, 520),
    ("k-corner-c",   572, 312, 786, 520),
    ("k-rule-arrow", 120, 536, 744, 616),
    ("k-rule-scroll",118, 646, 748, 746),
    ("k-rule-twin",   84, 802, 780, 904),
    ("k-ribbon",      66, 920, 796, 1088),
]


def main():
    sheet = Image.open(SHEET).convert("RGBA")
    ongreen = Image.new("RGBA", sheet.size, (12, 60, 44, 255))
    ongreen.alpha_composite(sheet)
    d = ImageDraw.Draw(ongreen)
    for name, x0, y0, x1, y1 in BOXES:
        d.rectangle((x0, y0, x1, y1), outline=(255, 60, 60, 255), width=2)
        d.text((x0 + 4, y0 + 4), name, fill=(255, 240, 200, 255))
    ongreen.convert("RGB").save(r"D:\shelem\docs\screens\element-boxes.png")
    print("boxes -> docs/screens/element-boxes.png")

    # every cut piece on the green, at its own size and at hand size
    pieces = [n for n, *_ in BOXES] + ["k-medallion"]
    cell = 380
    cols = 3
    rows = (len(pieces) + cols - 1) // cols
    c = Image.new("RGB", (cols * cell, rows * cell), (10, 44, 34))
    dc = ImageDraw.Draw(c)
    for i, n in enumerate(pieces):
        p = Image.open(os.path.join(OUT, n + ".png"))
        sc = min((cell - 40) / p.width, (cell - 40) / p.height, 1.6)
        p = p.resize((int(p.width * sc), int(p.height * sc)), Image.LANCZOS)
        x = (i % cols) * cell + (cell - p.width) // 2
        y = (i // cols) * cell + 26 + (cell - 26 - p.height) // 2
        c.paste(p, (x, y), p)
        dc.text(((i % cols) * cell + 8, (i // cols) * cell + 6), n, fill=(240, 225, 180))
    c.save(r"D:\shelem\docs\screens\elements-cut.png")
    print("cuts  -> docs/screens/elements-cut.png", c.size)


if __name__ == "__main__":
    main()
