#!/usr/bin/env python
# Draw layer bboxes + names over a PSD composite export, so each layer's art is identifiable.
import sys, os, glob
from PIL import Image, ImageDraw, ImageFont
from psd_tools import PSDImage

PSD = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"
OUT = sys.argv[2] if len(sys.argv) > 2 else r"D:\shelem\docs\screens\psd-map.png"
SCALE = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0

psd = PSDImage.open(PSD)
W, H = psd.width, psd.height
comp = psd.composite(viewport=(0, 0, W, H)).convert("RGBA")
bg = Image.new("RGBA", (W, H), (12, 26, 30, 255))
bg.alpha_composite(comp)
img = bg.convert("RGB")
img = img.resize((int(W * SCALE), int(H * SCALE)), Image.LANCZOS)
d = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", int(15 * SCALE))
except Exception:
    font = ImageFont.load_default()

items = []
def walk(nodes, path):
    for n in nodes:
        if n.is_group():
            items.append((n, path + n.name + "/", True))
            walk(n, path + n.name + "/")
        else:
            items.append((n, path, False))
walk(psd, "")

for i, (n, path, grp) in enumerate(items):
    bbox = [v * SCALE for v in n.bbox]
    if grp:
        d.rectangle(bbox, outline=(255, 90, 90), width=1)
        continue
    d.rectangle(bbox, outline=(0, 255, 200), width=2)
    label = "%d %s" % (i, n.name)
    tx, ty = bbox[0] + 3, bbox[1] + 2
    tw = d.textlength(label, font=font)
    d.rectangle([tx - 2, ty - 1, tx + tw + 2, ty + 17 * SCALE], fill=(0, 0, 0))
    d.text((tx, ty), label, fill=(255, 240, 120), font=font)

img.save(OUT)
print("wrote", OUT, img.size)
for i, (n, path, grp) in enumerate(items):
    print("%2d %s%-22s off=%s size=%sx%s comp=%s" % (
        i, path, n.name, n.offset, n.width, n.height, n.visible))
