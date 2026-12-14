import sys
from PIL import Image
import numpy as np

src = r"D:\shelem\backend\cmd\play\web\assets\ui-p\pf-card-ring.png"
im = Image.open(src).convert("RGBA")
W, H = im.size
print("ring", W, H)

def zoom(box, f):
    c = im.crop(box)
    return c.resize((c.width * f, c.height * f), Image.NEAREST)

tiles = [
    ((280, 0, 520, 100), 3, "top-centre (crest inpaint)"),
    ((0, 140, 70, 290), 3, "left rail centre (diamond inpaint)"),
    ((725, 140, 795, 290), 3, "right rail centre (diamond inpaint)"),
    ((520, 0, 795, 70), 3, "top-right (tab inpaint)"),
    ((0, 0, 160, 160), 3, "top-left corner"),
]
pads = 10
cols_w = max(t[0][2] - t[0][0] for t in tiles) * 3 + 2 * pads
rows_h = sum((t[0][3] - t[0][1]) * t[1] + pads for t in tiles) + pads
sheet = Image.new("RGBA", (cols_w, rows_h), (30, 30, 34, 255))
y = pads
for box, f, name in tiles:
    t = zoom(box, f)
    sheet.paste(t, (pads, y), t)
    print(name, box, "->", t.size, "y", y)
    y += t.height + pads
out = r"D:\shelem\docs\screens\ring-zoom.png"
sheet.save(out)
print("saved", out, sheet.size)
