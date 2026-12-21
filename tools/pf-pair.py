"""Build readable mock|mine comparison bands for the profile screen.

    python tools/pf-pair.py [mine.png]

Panels are 460 px wide: mock (left) vs my render (right).
Bands: 0-350, 330-680, 660-997.  Output: .psd-new/band-<a|b|c>.jpg
"""
import sys, os
from PIL import Image, ImageDraw

W = 460
MOCK = ".psd-new/mock-profile.jpg"
MINE = sys.argv[1] if len(sys.argv) > 1 else ".psd-new/mine-full2.png"
BANDS = [(0, 350), (330, 680), (660, 997)]
NAMES = "abc"

mock = Image.open(MOCK).convert("RGB")
if mock.width != W:
    mock = mock.resize((W, round(mock.height * W / mock.width)), Image.LANCZOS)
mine = Image.open(MINE).convert("RGB")
if mine.width != W:
    mine = mine.resize((W, round(mine.height * W / mine.width)), Image.LANCZOS)
print("mock", mock.size, "mine", mine.size)

for (y0, y1), n in zip(BANDS, NAMES):
    h = min(y1, max(mock.height, mine.height)) - y0
    canvas = Image.new("RGB", (W * 2 + 6, h), (28, 28, 28))
    for i, im in enumerate((mock, mine)):
        band = Image.new("RGB", (W, h), (12, 20, 24))
        crop = im.crop((0, y0, W, min(y0 + h, im.height)))
        band.paste(crop, (0, 0))
        canvas.paste(band, (i * (W + 6), 0))
    d = ImageDraw.Draw(canvas)
    d.line([(W + 3, 0), (W + 3, h)], fill=(90, 90, 90), width=2)
    d.text((6, 4), f"y{y0}-{y0+h}", fill=(255, 220, 120))
    d.text((W + 12, 4), f"y{y0}-{y0+h}", fill=(255, 220, 120))
    out = f".psd-new/band-{n}.jpg"
    canvas.save(out, quality=88)
    print(out, canvas.size, os.path.getsize(out), "bytes")
