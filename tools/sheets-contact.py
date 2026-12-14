import os, glob
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\.psd-new\sheets-contact.png"

files = []
for i in range(1, 11):
    for ext in (".png", ".jpeg", ".jpg"):
        p = os.path.join(SRC, f"Gemini_Generated_Image ({i}){ext}")
        if os.path.exists(p):
            files.append((i, p))
            break
for name in ("Gemini_Generated_Image.png", "Gemini_Generated_Image.jpeg"):
    p = os.path.join(SRC, name)
    if os.path.exists(p):
        files.append((0, p))

print("files:")
cols, cw, ch = 4, 250, 445
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * cw, rows * ch), (20, 20, 24))
d = ImageDraw.Draw(sheet)
for k, (i, p) in enumerate(files):
    im = Image.open(p).convert("RGB")
    print(f"  ({i}) {os.path.basename(p)} {im.size}")
    s = min(cw / im.width, (ch - 22) / im.height)
    t = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    x = (k % cols) * cw + (cw - t.width) // 2
    y = (k // cols) * ch + 22 + ((ch - 22) - t.height) // 2
    sheet.paste(t, (x, y))
    d.text(((k % cols) * cw + 8, (k // cols) * ch + 6), f"#{i}  {im.width}x{im.height}", fill=(255, 240, 180))
sheet.save(OUT)
print("saved", OUT, sheet.size)
