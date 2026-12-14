# -*- coding: utf-8 -*-
"""Locate the green action button, the people capsule and the notch on each of
sheet 9's four panels, per row band, with a colour test (not a luma test)."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()

# row bands (the cut boxes)
BANDS = [('row1', 391, 593), ('row2', 618, 820), ('row3', 846, 1048), ('row4', 1074, 1276)]


def green(p):
    r, g, b, a = p
    return a > 100 and g > 60 and g - r > 18 and g - b > 18


def rle(vals):
    out = []
    cur = None
    for k, v in vals:
        if cur is None:
            cur = [k, k, v]
        elif cur[2] == v:
            cur[1] = k
        else:
            out.append(tuple(cur))
            cur = [k, k, v]
    if cur:
        out.append(tuple(cur))
    return out


for tag, y0, y1 in BANDS:
    h = y1 - y0
    # green button: scan the band y0+131..y0+180
    cols = [(x, sum(1 for y in range(y0 + 131, min(y1, y0 + 180)) if green(px[x, y]))) for x in range(380, 700)]
    runs = [r for r in rle(cols) if r[2] > 3]
    print('%s green cols (x0,x1,count): %s' % (tag, runs))
    rows = [(y, sum(1 for x in range(400, 690) if green(px[x, y]))) for y in range(y0 + 110, min(y1 + 20, y0 + 210))]
    rruns = [r for r in rle(rows) if r[2] > 3]
    print('%s green rows (y0,y1,count): %s' % (tag, rruns))
print()
for tag, y0, y1 in BANDS:
    # notch: dark band at the very top of the panel
    rows = [(y, sum(1 for x in range(150, 675) if px[x, y][3] > 60 and sum(px[x, y][:3]) / 3 < 100))
            for y in range(y0 - 4, y0 + 90)]
    print('%s notch rows: %s' % (tag, [r for r in rle(rows) if r[2] > 20]))
print()
for tag, y0, y1 in BANDS:
    # people capsule: band y0+45..y0+90, dark, in x 460..670
    cols = [(x, sum(1 for y in range(y0 + 45, y0 + 92) if px[x, y][3] > 60 and sum(px[x, y][:3]) / 3 < 100))
            for x in range(440, 690)]
    print('%s capsule cols: %s' % (tag, [r for r in rle(cols) if r[2] > 5]))
print()
for tag, y0, y1 in BANDS:
    # tray right edges / coin glyphs: dark band y0+55..y0+125
    cols = [(x, sum(1 for y in range(y0 + 52, y0 + 128) if px[x, y][3] > 60 and sum(px[x, y][:3]) / 3 < 100))
            for x in range(70, 470)]
    print('%s tray cols: %s' % (tag, [r for r in rle(cols) if r[2] > 8]))
