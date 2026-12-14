"""Stack two crops (design above, render below) at one zoom, for looking at one band.

    python tools/pf-ustack.py <a> ay0 ay1 <b> by0 by1 zoom out.jpg [x0 x1]

Both images are scaled to 460 px wide first; the optional x0/x1 (default 24 436) is the
column range in that frame.
"""
import sys, os
from PIL import Image, ImageDraw

a_p, ay0, ay1, b_p, by0, by1, zoom, out = (
    sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], int(sys.argv[5]),
    int(sys.argv[6]), float(sys.argv[7]), sys.argv[8])
x0, x1 = (int(sys.argv[9]), int(sys.argv[10])) if len(sys.argv) > 10 else (24, 436)


def crop(p, y0, y1):
    im = Image.open(p).convert("RGB")
    if im.width != 460:
        im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
    c = im.crop((x0, y0, x1, y1))
    return c.resize((int(c.width * zoom), int(c.height * zoom)), Image.LANCZOS)


tops = [crop(a_p, ay0, ay1), crop(b_p, by0, by1)]
w = tops[0].width
H = sum(t.height + 20 for t in tops) + 4
canvas = Image.new("RGB", (w, H), (24, 28, 32))
d = ImageDraw.Draw(canvas)
y = 0
for t, label in zip(tops, ["DESIGN " + os.path.basename(a_p) + " y%d..%d" % (ay0, ay1),
                           "RENDER " + os.path.basename(b_p) + " y%d..%d" % (by0, by1)]):
    d.text((4, y + 4), label, fill=(255, 224, 140))
    canvas.paste(t, (0, y + 20))
    y += t.height + 20
canvas.save(out, quality=88)
print(out, canvas.size, os.path.getsize(out), "bytes")
