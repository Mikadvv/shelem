"""Row colour profile of one column window -- where a plate starts and ends.

    python tools/pf-colprof.py <image> x0 x1 y0 y1
"""
import sys
import numpy as np
from PIL import Image

path, x0, x1, y0, y1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
im = Image.open(path).convert("RGB")
if im.width != 460:
    im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
a = np.asarray(im).astype(np.int16)
print("==", path, im.size, "x %d..%d" % (x0, x1))
for y in range(y0, y1):
    m = a[y, x0:x1].mean(axis=0).round().astype(int)
    print("y%4d  %3d %3d %3d" % (y, m[0], m[1], m[2]))
