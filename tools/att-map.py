import os, glob, time
from PIL import Image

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
    rows.append((os.stat(p).st_mtime, w, h, os.stat(p).st_size, p))
rows.sort(reverse=True)
rows = rows[:48]
out = []
for k, (mt, w, h, sz, p) in enumerate(rows):
    out.append(f"{k:>3} {w}x{h} {sz:>9} {time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(mt))} {p}")
with open(r"D:\shelem\.psd-new\att-map.txt", "w", encoding="utf-8") as f:
    f.write("\n".join(out))
print("\n".join(out))
