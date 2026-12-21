# -*- coding: utf-8 -*-
"""Final geometry pass for sheet 9: notch / capsule / button rectangles per row,
with panel-relative and sheet fractions printed. Deterministic by design: the
same rectangles are used for all four rows so the rhythm stays even."""
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (9).png'
im = Image.open(SHEET).convert('RGBA')
px = im.load()
BANDS = [('row1', 391, 593), ('row2', 618, 820), ('row3', 846, 1048), ('row4', 1074, 1276)]


def lum(p):
    return (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000


def dark(x, y):
    p = px[x, y]
    return p[3] > 200 and lum(p) < 105


print('%-6s %-26s %-26s %-26s' % ('row', 'notch(x0,y0,x1,y1)', 'capsule', 'button(green)'))


def green(p):
    r, g, b, a = p
    return a > 100 and g - r > 18 and g - b > 18


for tag, y0, y1 in BANDS:
    # notch: top strip 22..46 below the panel top, dark, right of centre
    ys = range(y0 + 20, y0 + 48)
    xs = [x for x in range(430, 690) if sum(1 for y in ys if dark(x, y)) >= 18]
    notch = (min(xs), y0 + 20, max(xs), y0 + 46)
    # capsule: strip y0+58..y0+84
    ys = range(y0 + 56, y0 + 86)
    xs = [x for x in range(430, 690) if sum(1 for y in ys if dark(x, y)) >= 20]
    cap = (min(xs), y0 + 56, max(xs), y0 + 86)
    # button: green
    xs = [x for x in range(400, 690) if sum(1 for y in range(y0 + 118, y0 + 180) if green(px[x, y])) >= 30]
    ys2 = [y for y in range(y0 + 100, y0 + 200) if sum(1 for x in range(480, 640) if green(px[x, y])) >= 60]
    btn = (min(xs), min(ys2), max(xs), max(ys2))
    line = '%-6s %-26s %-26s %-26s' % (tag, notch, cap, btn)
    print(line)

# relative to the panel box of row1 (x 73..682, y 391..593), width 609, height 202
P = (73, 391, 682, 593)
W = P[2] - P[0]
H = P[3] - P[1]


def rel(name, box):
    x0, y0, x1, y1 = box
    print('%-8s l %6.2f%%  t %6.2f%%  w %6.2f%%  h %6.2f%%   (sheet l %.2f%% t %.2f%% w %.2f%%)'
          % (name, (x0 - P[0]) / W * 100, (y0 - P[1]) / H * 100,
             (x1 - x0) / W * 100, (y1 - y0) / H * 100,
             (x0 - P[0]) / W * 100, (y0 - P[1]) / H * 100, (x1 - x0) / W * 100))


rel('tray1', (87, 443, 439, 483))
rel('tray2', (87, 489, 439, 529))
rel('capsule', (440, 443, 675, 474))
rel('button', (479, 510, 642, 566))
