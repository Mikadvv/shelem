"""Is the mock a mirror of the profile PSD composite?  (PSD | mirrored PSD | mock)

    python tools/pf-psd-mirror.py [height]
"""
import sys
from PIL import Image, ImageDraw

H = int(sys.argv[1]) if len(sys.argv) > 1 else 360
c = Image.open(".psd-new/ls/L000_layer-000.png").convert("RGB")
c = c.resize((460, round(c.height * 460 / c.width)), Image.LANCZOS)
cf = c.transpose(Image.FLIP_LEFT_RIGHT)
m = Image.open(".psd-new/mock-profile.jpg").convert("RGB")

canv = Image.new("RGB", (460 * 3 + 12, H), (30, 30, 30))
for i, im in enumerate((c, cf, m)):
    canv.paste(im.crop((0, 0, 460, min(H, im.height))), (i * (460 + 6), 0))
d = ImageDraw.Draw(canv)
for i in range(1, 3):
    d.line([(i * (460 + 6) - 3, 0), (i * (460 + 6) - 3, H)], fill=(255, 120, 120), width=2)
canv.save(".psd-new/cmp-psd-mirror.jpg", quality=88)
print(canv.size, c.size)
