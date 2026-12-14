"""Locate the owner's profile mock inside the harness attachment store.

Attachment objects are stored without a file extension, so filter by decoding the
image instead of by suffix.
"""
import os
from PIL import Image

ROOT = r"C:\Users\atiye\.dsh\attachments\v1\objects"
rows = []
for dirpath, _dirs, files in os.walk(ROOT):
    for fn in files:
        p = os.path.join(dirpath, fn)
        try:
            with Image.open(p) as im:
                w, h = im.size
                fmt = im.format
        except Exception:
            continue
        rows.append((os.path.getmtime(p), w, h, fmt, p))

rows.sort(reverse=True)
print("--- aspect 0.43..0.50, height >= 900 (mock-shaped) ---")
for mt, w, h, fmt, p in rows:
    if h >= 900 and 0.43 <= w / h <= 0.50:
        print(f"{w}x{h} {fmt:5s} {p}")
print("--- newest 30 images of any shape ---")
for mt, w, h, fmt, p in rows[:30]:
    print(f"{w}x{h} {fmt:5s} {p}")
print(f"-- {len(rows)} image(s) in the store")
