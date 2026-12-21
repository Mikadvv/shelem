import os
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\.psd-new\sheets-contact2.png"

files = [f for f in sorted(os.listdir(SRC)) if f.lower().endswith((".png", ".jpeg", ".jpg"))]
files = [f for f in files if "(" not in f]
print("files:")
cols, cw, ch = 4, 250, 450
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * cw, max(1, rows) * ch), (20, 20, 24))
d = ImageDraw.Draw(sheet)
for k, f in enumerate(files):
    p = os.path.join(SRC, f)
    im = Image.open(p).convert("RGB")
    print(f"  {f} {im.size}")
    s = min(cw / im.width, (ch - 22) / im.height)
    t = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    x = (k % cols) * cw + (cw - t.width) // 2
    y = (k // cols) * ch + 22 + ((ch - 22) - t.height) // 2
    sheet.paste(t, (x, y))
    d.text(((k % cols) * cw + 6, (k // cols) * ch + 6), f"{k}:{f[:26]} {im.width}x{im.height}", fill=(255, 240, 180))
sheet.save(OUT)
print("saved", OUT, sheet.size)
