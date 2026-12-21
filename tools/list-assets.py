# -*- coding: utf-8 -*-
"""List every PNG under web/assets with its pixel size, so button/plate layers can be identified."""
import os
from PIL import Image

BASE = r"D:\shelem\backend\cmd\play\web\assets"
OUT = r"D:\shelem\.psd-new\assets-list.txt"

rows = []
for root, dirs, files in os.walk(BASE):
    for f in files:
        if not f.lower().endswith(".png"):
            continue
        p = os.path.join(root, f)
        rel = os.path.relpath(p, BASE).replace(os.sep, "/")
        try:
            with Image.open(p) as im:
                w, h = im.size
        except Exception as e:
            rows.append((rel, 0, 0, "ERR " + str(e)[:40]))
            continue
        rows.append((rel, w, h, ""))

rows.sort()
with open(OUT, "w", encoding="utf-8") as fh:
    for rel, w, h, err in rows:
        fh.write("%-46s %5dx%-5d %s\n" % (rel, w, h, err))
print("wrote", OUT, len(rows), "files")
