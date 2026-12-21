# -*- coding: utf-8 -*-
"""Where does the ring actually put its ink?  Prints the opaque runs down the
vertical centre (the top/bottom rail) and across the horizontal centre (the side
rails), so the CSS overlays can be nailed to the frame instead of to a guess."""
import numpy as np
from PIL import Image

P = r"D:\shelem\backend\cmd\play\web\assets\ui-p\pf-card-ring.png"
im = Image.open(P).convert("RGBA")
a = np.array(im)
H, W = a.shape[:2]
al = a[:, :, 3]
print("canvas %dx%d" % (W, H))


def runs(mask):
    out, start = [], None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i - 1))
            start = None
    if start is not None:
        out.append((start, len(mask) - 1))
    return out


gold = (a[:, :, 0].astype(int) > 110) & (a[:, :, 0].astype(int) > a[:, :, 2].astype(int) + 25) & (al >= 128)
for col in (W // 2, W // 2 - 1):
    print("col %d top   gold 0..140 :" % col, runs(gold[:140, col]))
    print("col %d bot   gold 268..%d:" % (col, H), runs(gold[268:, col]))
    print("col %d top alpha 0..140  :" % col, runs(al[:140, col] >= 128))
for row in (H // 2, H // 2 - 1):
    print("row %d left  gold 0..145 :" % row, runs(gold[row, :145]))
    print("row %d right gold 650..%d:" % (row, W), runs(gold[row, 650:]))
    print("row %d left alpha 0..145 :" % row, runs(al[row, :145] >= 128))
    print("row %d lt colour         :" % row, [tuple(int(v) for v in a[row, c]) for c in (4, 20, 40, 60, 80, 100, 120, 144)])
ys, xs = np.where(al >= 128)
print("ink bbox x %d..%d  y %d..%d" % (xs.min(), xs.max(), ys.min(), ys.max()))
