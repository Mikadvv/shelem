# -*- coding: utf-8 -*-
# Compare the two candidate ground images and locate the table rim inside each.
from PIL import Image
import numpy as np

paths = {
    "t-ground": r"D:\shelem\backend\cmd\play\web\assets\ui-t\t-ground.jpg",
    "mz-ground": r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-ground.jpg",
    "L001-psd": r"D:\shelem\.psd-miz\L001_gemini-generated-image-1-001.png",
}
small = {}
for k, p in paths.items():
    im = Image.open(p).convert("RGB")
    print(k, "size", im.size)
    small[k] = np.asarray(im.resize((216, 384), Image.LANCZOS), dtype=np.int16)

ks = list(paths)
for i in range(len(ks)):
    for j in range(i + 1, len(ks)):
        a, b = small[ks[i]], small[ks[j]]
        print("diff %s vs %s: mean_abs=%.2f" % (ks[i], ks[j], np.abs(a - b).mean()))

# where is the table? look at a mid row of each: print RGB at 0,5,10,...,95 % width
for k in ks:
    im = Image.open(paths[k]).convert("RGB")
    a = np.asarray(im, dtype=np.uint8)
    H, W = a.shape[:2]
    for frac in (0.45, 0.62, 0.78):
        y = int(H * frac)
        row = a[y]
        samples = []
        for xf in range(0, 100, 5):
            x = min(W - 1, int(W * xf / 100))
            samples.append("%d%%:(%d,%d,%d)" % (xf, row[x][0], row[x][1], row[x][2]))
        print("%s y=%.2f %s" % (k, frac, " ".join(samples)))
    print()
