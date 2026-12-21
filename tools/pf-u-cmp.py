"""Side-by-side zoom of one region: the owner's design sheet vs the live render.

    python tools/pf-u-cmp.py <mock> <mine> x0 y0 x1 y1 zoom out.jpg

`mock` is scaled to 460 px wide first (the design sheet is 756 wide, the render is
460), so both panels are in the same 460-column frame.  The crop rectangle is in
that frame.  Output: mock | mine, divider, at `zoom` x.
"""
import sys, os
from PIL import Image, ImageDraw

mock_p, mine_p, x0, y0, x1, y1, zoom, out = (
    sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]),
    int(sys.argv[5]), int(sys.argv[6]), float(sys.argv[7]), sys.argv[8])


def load(p):
    im = Image.open(p).convert("RGB")
    if im.width != 460:
        im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
    return im


mock, mine = load(mock_p), load(mine_p)
print("mock", mock.size, "mine", mine.size)
rect = (x0, y0, x1, y1)
w, h = int((x1 - x0) * zoom), int((y1 - y0) * zoom)
panels = [im.crop(rect).resize((w, h), Image.LANCZOS) for im in (mock, mine)]
canvas = Image.new("RGB", (w * 2 + 6, h + 22), (24, 28, 32))
canvas.paste(panels[0], (0, 22))
canvas.paste(panels[1], (w + 6, 22))
d = ImageDraw.Draw(canvas)
d.line([(w + 3, 0), (w + 3, h + 22)], fill=(200, 90, 90), width=2)
d.text((4, 6), "DESIGN %s  (%d..%d, %d..%d)" % (os.path.basename(mock_p), x0, x1, y0, y1), fill=(255, 220, 120))
d.text((w + 10, 6), "RENDER %s" % os.path.basename(mine_p), fill=(255, 220, 120))
canvas.save(out, quality=86)
print(out, canvas.size, os.path.getsize(out), "bytes")
