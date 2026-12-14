import json, os
from PIL import Image, ImageDraw
from PIL import ImageFont

root = r"D:\shelem\.psd-miz"
L = json.load(open(os.path.join(root, "layers.json"), encoding="utf-8"))
L = L.get("layers", L) if isinstance(L, dict) else L
want = [7, 8, 9, 10, 11, 12, 13, 14, 17, 21, 22, 23, 24, 25, 26, 33, 148]
by = {l["index"]: l for l in L if isinstance(l, dict)}

try:
    font = ImageFont.truetype(r"C:\Windows\Fonts\segoeui.ttf", 13)
except Exception:
    font = ImageFont.load_default()

CELL = 190
COLS = 5
ROWS = (len(want) + COLS - 1) // COLS
sheet = Image.new("RGB", (COLS * CELL, ROWS * (CELL + 18)), (24, 24, 28))
d = ImageDraw.Draw(sheet)
for i, idx in enumerate(want):
    l = by.get(idx)
    if not l:
        continue
    fn = l.get("file") or ""
    if not fn:
        import glob
        g = glob.glob(os.path.join(root, "L%03d*.png" % idx))
        fn = os.path.basename(g[0]) if g else ""
    p = os.path.join(root, fn)
    if not fn or not os.path.exists(p):
        print("skip", idx, l.get("name"))
        continue
    im = Image.open(p).convert("RGBA")
    w, h = im.size
    f = min((CELL - 14) / w, (CELL - 14) / h, 3.0)
    im = im.resize((max(1, int(w * f)), max(1, int(h * f))), Image.LANCZOS)
    # paste on a mid-grey checker so alpha is visible
    tile = Image.new("RGB", (CELL, CELL), (150, 150, 155))
    tile.paste(im.convert("RGB"), ((CELL - im.width) // 2, (CELL - im.height) // 2), im)
    cx, cy = (i % COLS) * CELL, (i // COLS) * (CELL + 18)
    sheet.paste(tile, (cx, cy))
    d.text((cx + 4, cy + CELL + 2), f"L{idx} {l['name'][:14]} {w}x{h}", fill=(235, 235, 235), font=font)
out = os.path.join(root, "montage-shown.png")
sheet.save(out)
print(out, sheet.size)
