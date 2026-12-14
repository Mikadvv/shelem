"""Final deliverable: the mock beside the render, full height, at 1:1.

    python tools/pf-final.py [out.png]

Left = the mock (460x985), right = the render (460x997), with a label strip.
"""
import sys
from PIL import Image, ImageDraw

out = sys.argv[1] if len(sys.argv) > 1 else ".psd-new/cmp-final.png"
mock = Image.open(".psd-new/mock-profile.jpg").convert("RGB")
mine = Image.open(".psd-new/mine-full4.png").convert("RGB")
H = max(mock.height, mine.height) + 26
canvas = Image.new("RGB", (mock.width + mine.width + 8, H), (22, 26, 30))
canvas.paste(mock, (0, 26))
canvas.paste(mine, (mock.width + 8, 26))
d = ImageDraw.Draw(canvas)
d.text((6, 6), "MOCK (target)", fill=(255, 224, 140))
d.text((mock.width + 14, 6), "RENDER (this app, demo account)", fill=(255, 224, 140))
d.line([(mock.width + 3, 26), (mock.width + 3, H)], fill=(180, 90, 90), width=2)
canvas.save(out)
print(out, canvas.size)
