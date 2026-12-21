# -*- coding: utf-8 -*-
"""What does the second auction shot put in the cartouche?"""
import numpy as np
from PIL import Image
REF = "D:\\shelem\\docs\\screens\\reference\\04-auction-110.png"
OUT = "D:\\shelem\\.psd-new\\"
im = Image.open(REF).convert("RGB")
print("size", im.size)
a = np.asarray(im).astype(np.int32)
# find the dialog: the gold header band is a wide bright horizontal run
lum = a.mean(axis=2)
rows = (lum > 150).sum(axis=1)
cand = np.where(rows > 700)[0]
print("bright rows:", cand.min() if len(cand) else None, cand.max() if len(cand) else None)
# crop the cartouche guess: same layout as 03 (dialog top 812 in a 2400-tall shot)
h = a.shape[0]
c = a[1170:1330, 447:712].astype(np.uint8)
Image.fromarray(c).resize((c.shape[1] * 5, c.shape[0] * 5), Image.LANCZOS).save(OUT + "cart04.png")
print("wrote cart04.png")
