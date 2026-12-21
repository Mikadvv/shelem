import os, glob, time
from PIL import Image, ImageDraw

root = r"C:\Users\atiye\.dsh\attachments"
rows = []
for p in glob.glob(os.path.join(root, "**", "*"), recursive=True):
    if not os.path.isfile(p):
        continue
    try:
        with Image.open(p) as im:
            w, h = im.size
    except Exception:
        continue
    if w < 560 or h / w < 1.55:
        continue
    rows.append((os.stat(p).st_mtime, w, h, p))
rows.sort(reverse=True)
rows = rows[:48]
print("count", len(rows))

cols, cw, ch = 6, 190, 400
g = (len(rows) + cols - 1) // cols
sheet = Image.new("RGB", (cols * cw, g * ch), (18, 18, 22))
d = ImageDraw.Draw(sheet)
for k, (mt, w, h, p) in enumerate(rows):
    im = Image.open(p).convert("RGB")
    s = min((cw - 6) / w, (ch - 40) / h)
    t = im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS)
    x = (k % cols) * cw + (cw - t.width) // 2
    y = (k // cols) * ch + 34 + ((ch - 34) - t.height) // 2
    sheet.paste(t, (x, y))
    lbl = f"{k} {w}x{h} {time.strftime('%H:%M', time.localtime(mt))}"
    d.text(((k % cols) * cw + 4, (k // cols) * ch + 4), lbl, fill=(255, 240, 180))
    d.text(((k % cols) * cw + 4, (k // cols) * ch + 18), p[-12:], fill=(160, 220, 255))
sheet.save(r"D:\shelem\.psd-new\att-contact.png")
print("saved", sheet.size)
for k, (mt, w, h, p) in enumerate(rows):
    print(k, w, h, time.strftime("%m-%d %H:%M:%S", time.localtime(mt)), p)
