import sys, os
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from PIL import Image, ImageDraw

d = r"D:\shelem\.psd-new\parts"
names = ["Layer_15", "Layer_14", "Layer_13", "Layer_12", "Layer_11", "Layer_10",
         "Layer_9", "Layer_8", "Layer_7", "Layer_6", "Layer_5", "Layer_4", "Layer_3"]
files = [f for f in sorted(os.listdir(d)) if f.endswith(".png")]
order = []
for n in names:
    for f in files:
        if f.startswith(n + "."):
            order.append(f)
# any leftovers
for f in files:
    if f not in order:
        order.append(f)

CELL = 240
PAD = 10
LAB = 22
cols = 4
rows = (len(order) + cols - 1) // cols
sheet = Image.new("RGB", (cols * (CELL + PAD) + PAD, rows * (CELL + PAD + LAB) + PAD), (30, 30, 34))
dr = ImageDraw.Draw(sheet)
for i, f in enumerate(order):
    im = Image.open(os.path.join(d, f)).convert("RGBA")
    bg = Image.new("RGB", im.size, (150, 150, 150))
    bg.paste(im, (0, 0), im)
    im = bg
    im.thumbnail((CELL, CELL))
    cx = PAD + (i % cols) * (CELL + PAD)
    cy = PAD + (i // cols) * (CELL + PAD + LAB)
    dr.text((cx + 4, cy + 4), f + " " + str(im.size), fill=(255, 240, 200))
    sheet.paste(im, (cx + (CELL - im.size[0]) // 2, cy + LAB + (CELL - im.size[1]) // 2))
sheet.save(r"D:\shelem\.psd-new\parts-sheet.png")
print(sheet.size, order)
