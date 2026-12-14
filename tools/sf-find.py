# -*- coding: utf-8 -*-
"""Locate the two things his frame.png bakes in that the app must draw itself:
the green LIVE badge (straddling the ring's top rail) and the small star at the
right end of the name capsule."""
import numpy as np
from PIL import Image

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
WIN = {"gold": (248, 512, 702, 1028), "silver": (808, 512, 1262, 1028)}

A = np.asarray(Image.open(SRC).convert("RGBA")).astype(np.float32)
al = A[..., 3]
R, G, B = A[..., 0], A[..., 1], A[..., 2]

# --- green live badge: green clearly dominant over both red and blue
green = (al > 10) & (G - R > 25) & (G - B > 25) & (G > 90)
for name, (x0, y0, x1, y1) in WIN.items():
    sub = np.zeros_like(green)
    sub[y0 - 120:y1, max(0, x0 - 120):min(al.shape[1], x1 + 120)] = True
    m = green & sub
    if m.any():
        ys, xs = np.nonzero(m)
        print("%-6s green %d px  box=(%d,%d,%d,%d)" %
              (name, int(m.sum()), xs.min(), ys.min(), xs.max(), ys.max()))
        # column profile of the badge extent
        for yy in range(ys.min(), ys.max() + 1, 4):
            r = np.nonzero(m[yy])[0]
            if r.size:
                print("        y=%4d x %4d..%4d n=%d" % (yy, r.min(), r.max(), r.size))
    else:
        print(name, "no green")

# --- small star on the name capsule: bright gold ink right of the text rect
TEXT = {"gold": (437, 932, 538, 984), "silver": (1008, 933, 1078, 984)}
for name, (tx0, ty0, tx1, ty1) in TEXT.items():
    x0, y0, x1, y1 = tx0, ty0 - 20, tx1 + 80, ty1 + 20
    sub = A[y0:y1, x0:x1]
    s = (sub[..., 3] > 10) & (sub[..., 0] > 150) & (sub[..., 1] > 110)
    if s.any():
        ys, xs = np.nonzero(s)
        print("%-6s star ink %d px box=(%d,%d,%d,%d)" %
              (name, int(s.sum()), xs.min() + x0, ys.min() + y0, xs.max() + x0, ys.max() + y0))
