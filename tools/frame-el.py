# -*- coding: utf-8 -*-
"""Extract every element of the new camera-frame mock-up (frame.png) as a clean PNG.
Connected components on alpha, saved to D:\\shelem\\.psd-new\\els2 plus a labelled sheet."""
import os, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
OUT = "D:\\shelem\\.psd-new\\els2"
SHEET = "D:\\shelem\\.psd-new\\els2-sheet.png"
ALPHA_T = 10
MIN_AREA = 60

im = Image.open(SRC).convert("RGBA")
A = np.array(im).astype(np.int16)
H, W = A.shape[:2]
a = A[..., 3]
ys, xs = np.nonzero(a > ALPHA_T)
pts = list(zip(ys.tolist(), xs.tolist()))
S = set(pts)
print("image", W, "x", H, "ink", len(pts))

seen = set()
comps = []
for p in pts:
    if p in seen:
        continue
    q = deque([p])
    seen.add(p)
    n = 0
    y0 = y1 = p[0]
    x0 = x1 = p[1]
    while q:
        y, x = q.popleft()
        n += 1
        if y < y0: y0 = y
        if y > y1: y1 = y
        if x < x0: x0 = x
        if x > x1: x1 = x
        for dy in (-1, 0, 1):
            yy = y + dy
            for dx in (-1, 0, 1):
                t = (yy, x + dx)
                if t in S and t not in seen:
                    seen.add(t)
                    q.append(t)
    comps.append(dict(area=n, x0=x0, y0=y0, x1=x1, y1=y1))

comps.sort(key=lambda c: -c["area"])
os.makedirs(OUT, exist_ok=True)
big = []
for c in comps:
    if c["area"] < MIN_AREA:
        continue
    sel = A[c["y0"]:c["y1"] + 1, c["x0"]:c["x1"] + 1]
    m = sel[..., 3] > ALPHA_T
    rgb = sel[..., :3][m].mean(axis=0)
    c["rgb"] = rgb
    big.append(c)

big.sort(key=lambda c: (0 if (c["x0"] + c["x1"]) / 2 < W / 2 else 1, c["y0"]))

tiles = []
for i, c in enumerate(big, 1):
    pad = 3
    box = (max(0, c["x0"] - pad), max(0, c["y0"] - pad),
           min(W, c["x1"] + 1 + pad), min(H, c["y1"] + 1 + pad))
    crop = im.crop(box)
    side = "L" if (c["x0"] + c["x1"]) / 2 < W / 2 else "R"
    name = "%02d%s_%d-%d_%dx%d" % (i, side, c["x0"], c["y0"],
                                   c["x1"] - c["x0"] + 1, c["y1"] - c["y0"] + 1)
    crop.save(os.path.join(OUT, name + ".png"))
    tiles.append((name, crop, c))
    print("%-30s area=%-7d box=(%d,%d,%d,%d) rgb=(%d,%d,%d)" %
          (name, c["area"], c["x0"], c["y0"], c["x1"], c["y1"],
           c["rgb"][0], c["rgb"][1], c["rgb"][2]))

# labelled contact sheet
if tiles:
    cols = 4
    Z = 0.30
    cw = int(1500 * Z)
    ch = int(cw * 0.62) + 26
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * ch), (238, 238, 238))
    d = ImageDraw.Draw(sheet)
    for i, (name, crop, c) in enumerate(tiles):
        r, k = divmod(i, cols)
        t = crop.resize((max(1, int(crop.width * Z)), max(1, int(crop.height * Z))))
        sheet.paste(t, (k * cw + 6, r * ch + 24), t)
        d.text((k * cw + 6, r * ch + 5), name, fill=(0, 0, 0))
    sheet.save(SHEET)
    print("sheet ->", SHEET)

# also: per-side bounding box of all ink (columns) for the two frames
for side, lo, hi in (("LEFT", 0, W // 2), ("RIGHT", W // 2, W)):
    sub = a[:, lo:hi] > ALPHA_T
    yy, xx = np.nonzero(sub)
    if len(yy):
        print("%s ink bbox x=%d..%d y=%d..%d" % (side, xx.min() + lo, xx.max() + lo, yy.min(), yy.max()))
