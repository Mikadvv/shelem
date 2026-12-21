import json, os
from PIL import Image, ImageDraw, ImageFont
from psd_tools import PSDImage

root = r"D:\shelem\.psd-miz"
rdir = os.path.join(root, "hidden")
os.makedirs(rdir, exist_ok=True)
L = json.load(open(os.path.join(root, "layers.json"), encoding="utf-8"))
L = L.get("layers", L) if isinstance(L, dict) else L

psd = PSDImage.open(r"D:\shelem\استایل جدید\seprated items miz.psd")
flat = list(psd.descendants())

def inside_centre(l):
    b = l.get("page_box") or [0, 0, 0, 0]
    x0, y0, x1, y1 = b
    return x0 >= 285 and x1 <= 575 and y0 >= 335 and y1 <= 725

cands = []
for l in L:
    if not isinstance(l, dict) or l.get("visible"):
        continue
    if l.get("file"):
        continue
    if inside_centre(l):
        continue
    cands.append(l)

cands.sort(key=lambda l: l["index"])
skip = {2, 29}  # alternative grounds, not UI items
cands = [l for l in cands if l["index"] not in skip]

print("hidden candidates:", len(cands))
items = []
for c in cands:
    idx = c["index"]
    match = [n for n in flat if getattr(n, "visible", True) is False and n.bbox == tuple(c["psd_bbox"])]
    if not match:
        continue
    node = match[0]
    try:
        im = node.composite()
    except Exception as e:
        print("composite fail", idx, e)
        continue
    if im is None:
        continue
    im = im.convert("RGBA")
    fn = os.path.join(rdir, "H%03d_%s.png" % (idx, c["name"].replace(" ", "-")[:16]))
    im.save(fn)
    items.append((idx, c["name"], fn, im.size))

print("exported:", len(items))
for i in items:
    print(" ", i[0], i[1], i[3])

try:
    font = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 13)
except Exception:
    font = ImageFont.load_default()
CELL = 150
COLS = 6
ROWS = (len(items) + COLS - 1) // COLS
sheet = Image.new("RGB", (COLS * CELL, ROWS * (CELL + 18)), (24, 24, 28))
d = ImageDraw.Draw(sheet)
for i, (idx, name, p, size) in enumerate(items):
    im = Image.open(p).convert("RGBA")
    f = min((CELL - 12) / im.width, (CELL - 12) / im.height, 2.2)
    im2 = im.resize((max(1, int(im.width * f)), max(1, int(im.height * f))), Image.LANCZOS)
    tile = Image.new("RGB", (CELL, CELL), (150, 150, 155))
    tile.paste(im2.convert("RGB"), ((CELL - im2.width) // 2, (CELL - im2.height) // 2), im2)
    cx, cy = (i % COLS) * CELL, (i // COLS) * (CELL + 18)
    sheet.paste(tile, (cx, cy))
    d.text((cx + 4, cy + CELL + 2), f"{idx} {name[:13]} {size[0]}x{size[1]}", fill=(235, 235, 235), font=font)
out = os.path.join(root, "montage-hidden.png")
sheet.save(out)
print(out, sheet.size)
