import sys
import numpy as np
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
im = Image.open(r"D:\shelem\.psd-new\psd-sheet.png").convert("RGB")
a = np.asarray(im).astype(int)
print("sheet", im.size)

# his four frames (184x187) in the separated sheet
frames = {"top": (340, 194, 524, 381), "left": (108, 440, 292, 627),
          "right": (572, 440, 756, 627), "bottom": (340, 760, 524, 947)}
for name, (x0, y0, x1, y1) in frames.items():
    sub = a[y0:y1, x0:x1]
    r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
    m = (g > r + 25) & (g > b + 25) & (g > 90)
    print("%-6s frame %s green px %d" % (name, (x0, y0, x1, y1), int(m.sum())))
    if m.sum():
        ys, xs = np.nonzero(m)
        print("        green bbox local x %d..%d y %d..%d  (of %d x %d)"
              % (xs.min(), xs.max(), ys.min(), ys.max(), x1 - x0, y1 - y0))

crops = [("top frame", (340, 194, 524, 381)), ("top frame TR corner", (455, 194, 530, 265)),
         ("left frame", (108, 440, 292, 627))]
S = 3
tiles = []
for label, box in crops:
    c = im.crop(box)
    c = c.resize((c.width * S, c.height * S), Image.LANCZOS)
    tiles.append((label, c))
W = max(t[1].width for t in tiles) + 8
sheet = Image.new("RGB", (W, sum(t[1].height + 20 for t in tiles)), (40, 40, 40))
from PIL import ImageDraw
d = ImageDraw.Draw(sheet)
y = 0
for label, c in tiles:
    d.text((4, y + 4), label, fill=(255, 240, 120))
    sheet.paste(c, (2, y + 20))
    y += c.height + 20
sheet.save(r"D:\shelem\.psd-new\psd-frames.png")
print("->", r"D:\shelem\.psd-new\psd-frames.png", sheet.size)
