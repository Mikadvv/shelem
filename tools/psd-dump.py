import sys
from psd_tools import PSDImage
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
p = r"D:\shelem\استایل جدید\seprated items miz.psd"
psd = PSDImage.open(p)
img = psd.composite()
img.convert("RGB").save(r"D:\shelem\.psd-new\psd-sheet.png")
print("composited", img.size)

names = []
for l in psd.descendants():
    names.append("%s [%s] %s" % (l.name, l.kind, getattr(l, "bbox", "")))
print("layers:", len(names))
for n in names:
    print("  " + n)
