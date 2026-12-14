"""Locate the owner's profile mock among the on-disk images.

The mock is the tall Gemini render (672x1439).  We scan the attachments store and
the sheet folder for images of that shape and print the closest ones.
"""
import os
import sys
from PIL import Image

ROOTS = [
    r"C:\Users\atiye\.dsh\attachments\v1\objects",
    r"D:\shelem\استایل جدید",
    r"D:\shelem\.psd-new",
]
WANT = (672, 1439)

hits = []
for root in ROOTS:
    for dirpath, _dirs, files in os.walk(root):
        for fn in files:
            if not fn.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                continue
            p = os.path.join(dirpath, fn)
            try:
                with Image.open(p) as im:
                    w, h = im.size
            except Exception:
                continue
            ar = h / w if w else 0
            if 2.05 <= ar <= 2.25 and h >= 900:
                hits.append((abs(w - WANT[0]) + abs(h - WANT[1]), w, h, p))

hits.sort()
for d, w, h, p in hits[:20]:
    print(f"{w}x{h}  d={d:5d}  {p}")
print(f"-- {len(hits)} candidate(s)")
