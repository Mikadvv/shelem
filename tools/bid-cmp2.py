# -*- coding: utf-8 -*-
"""Wide look at the ORIGINAL grey-line area to locate the digits + any icon."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\"
OUT = "D:\\shelem\\.psd-new\\"
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.uint8)
body = np.asarray(Image.open(DST + "bid-body.png").convert("RGB")).astype(np.uint8)

# ref x 37..1043 (whole dialog), ref y 1060..1145 (the grey line band)
orig = src[1060:1146, 41:1040]
clean = body[1060 - 946:1146 - 946, 0:999]
gap = np.full((8, orig.shape[1], 3), 255, np.uint8)
both = np.concatenate([orig, gap, clean], axis=0)
Image.fromarray(both).resize((both.shape[1] * 2, both.shape[0] * 2), Image.LANCZOS) \
    .save(OUT + "cmp-line.png")
print("rows 1060..1145  orig top / clean bottom ->", both.shape)

# where exactly is ink in this band (original)?
lum = src[1060:1146, 37:1044].mean(axis=2)
m = lum > 70
cols = np.where(m.sum(axis=0) > 0)[0]
print("orig ink cols in band:", cols.min(), "..", cols.max())
runs = []
prev = None
start = None
for c in range(m.shape[1]):
    if m[:, c].any():
        if start is None:
            start = c
        prev = c
    else:
        if start is not None and c - prev > 6:
            runs.append((start + 37, prev + 37))
            start = None
if start is not None:
    runs.append((start + 37, prev + 37))
print("ink runs (ref x):", runs)
