# -*- coding: utf-8 -*-
"""Colour-class decomposition of frame.png: locate ring / LIVE badge / LIVE pill /
camera icon / mic icon / nameplate / star badges and the baked-in text, per side."""
import os
from collections import deque
import numpy as np
from PIL import Image

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
im = Image.open(SRC).convert("RGBA")
A = np.array(im).astype(np.int16)
H, W = A.shape[:2]
R, G, B, AL = A[..., 0], A[..., 1], A[..., 2], A[..., 3]
lum = (0.299 * R + 0.587 * G + 0.114 * B)
ink = AL > 10


def label(mask, min_area=30):
    ys, xs = np.nonzero(mask)
    S = set(zip(ys.tolist(), xs.tolist()))
    seen = set()
    out = []
    for p in list(S):
        if p in seen:
            continue
        q = deque([p]); seen.add(p); n = 0
        y0 = y1 = p[0]; x0 = x1 = p[1]
        while q:
            y, x = q.popleft(); n += 1
            y0 = min(y0, y); y1 = max(y1, y); x0 = min(x0, x); x1 = max(x1, x)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    t = (y + dy, x + dx)
                    if t in S and t not in seen:
                        seen.add(t); q.append(t)
        if n >= min_area:
            out.append((n, x0, y0, x1, y1))
    return sorted(out, key=lambda t: -t[0])


def show(tag, cls, min_area=30):
    print("== %s" % tag)
    for n, x0, y0, x1, y1 in label(cls & ink, min_area):
        sel = A[y0:y1 + 1, x0:x1 + 1]
        m = cls[y0:y1 + 1, x0:x1 + 1] & ink[y0:y1 + 1, x0:x1 + 1]
        rgb = sel[..., :3][m].mean(axis=0).round(0) if m.any() else [0, 0, 0]
        print("   area=%-6d box=(%d,%d,%d,%d) w=%d h=%d rgb=%s" %
              (n, x0, y0, x1, y1, x1 - x0 + 1, y1 - y0 + 1, list(rgb)))


green = (G - R > 30) & (G - B > 30) & (G > 110)
red = (R > 130) & (R - G > 60) & (R - B > 60)
dark = (lum < 120) & (B >= R - 10) & (B - R > 4)
gold = (R - B > 45) & (R > 120) & (G > 90) & (B < 170) & ~red
light = (lum > 150) & (abs(R - B) < 40)
silver = (abs(R - B) < 22) & (abs(R - G) < 22) & (lum > 130) & (lum < 235) & (B >= R)

show("GREEN (LIVE badge)", green)
show("RED (dots / mute slash)", red, 20)
show("DARK (pill, plate, cam, mic circle)", dark, 40)
show("GOLD", gold, 40)
show("LIGHT (name text / glyphs)", light, 20)

# zoom crops of the left plate region and left star badge for visual inspection
out = "D:\\shelem\\.psd-new"
for tag, box in (("plateL", (300, 900, 680, 1010)), ("plateR", (860, 900, 1240, 1010))):
    c = im.crop(box)
    c.resize((c.width * 3, c.height * 3), Image.NEAREST).save(os.path.join(out, tag + "-x3.png"))
for tag, box in (("pillL", (290, 620, 470, 700)), ("starL", (320, 920, 440, 1005))):
    c = im.crop(box)
    c.resize((c.width * 4, c.height * 4), Image.NEAREST).save(os.path.join(out, tag + "-x4.png"))
print("crops written")
