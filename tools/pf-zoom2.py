"""Side-by-side zoom of the same rect from the mock and from my render.

    python tools/pf-zoom2.py x0 y0 x1 y1 out.jpg [mine.png] [zoom]

Coordinates are in the 460-wide screen frame.  Output = mock | mine.
"""
import sys, os
from PIL import Image, ImageDraw

x0, y0, x1, y1 = (int(v) for v in sys.argv[1:5])
out = sys.argv[5]
mine_p = sys.argv[6] if len(sys.argv) > 6 else ".psd-new/mine-full2.png"
zoom = float(sys.argv[7]) if len(sys.argv) > 7 else 2.0

W = 460


def panel(p):
    im = Image.open(p).convert("RGB")
    if im.width != W:
        im = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    return im


a = panel(".psd-new/mock-profile.jpg").crop((x0, y0, x1, y1))
b = panel(mine_p).crop((x0, y0, x1, y1))
h = max(a.height, b.height)
canvas = Image.new("RGB", (a.width * 2 + 6, h), (30, 30, 30))
canvas.paste(a, (0, 0))
canvas.paste(b, (a.width + 6, 0))
ImageDraw.Draw(canvas).line([(a.width + 3, 0), (a.width + 3, h)], fill=(255, 120, 120), width=2)
if zoom != 1:
    canvas = canvas.resize((round(canvas.width * zoom), round(canvas.height * zoom)), Image.LANCZOS)
canvas.save(out, quality=90)
print(out, canvas.size, os.path.getsize(out), "bytes")
