"""Row/column profile of "gold" pixels -- finds the card rails in the design and the render.

    python tools/pf-rails.py <image> x0 x1 y0 y1 [--min 12]

`image` is scaled to 460 px wide first when it is not already.  Prints every row whose
gold pixel count in x0..x1 reaches --min, plus the column runs on the strongest rows.
"""
import sys
import numpy as np
from PIL import Image

img = sys.argv[1]
x0, x1, y0, y1 = (int(v) for v in sys.argv[2:6])
thr = 12
if "--min" in sys.argv:
    thr = int(sys.argv[sys.argv.index("--min") + 1])

im = Image.open(img).convert("RGB")
if im.width != 460:
    im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
a = np.asarray(im).astype(np.int16)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
gold = (r > 130) & (g > 95) & (b < 140) & ((r - b) > 40)

sub = gold[y0:y1, x0:x1]
rows = sub.sum(axis=1)
print("%s  size %s  gold rect x%d..%d y%d..%d  thr %d" % (img, im.size, x0, x1, y0, y1, thr))
print("rows with gold >= thr:")
run = None
for i, c in enumerate(rows):
    y = y0 + i
    if c >= thr and run is None:
        run = y
    if (c < thr or i == len(rows) - 1) and run is not None:
        end = y if c >= thr else y - 1
        peak = int(rows[run - y0:end - y0 + 1].max())
        print("  y %4d..%4d  (%2d rows) peak %d" % (run, end, end - run + 1, peak))
        run = None
