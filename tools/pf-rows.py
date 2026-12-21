"""Bright-text row bands inside a column -- reads the text lines of a card off an image.

    python tools/pf-rows.py <image> x0 x1 y0 y1 [--min 5] [--gap 3]

Prints each run of rows (allowing `gap` blank rows inside a run) whose count of bright
pixels in x0..x1 is at least `min`.  Images are scaled to 460 px wide first.
"""
import sys
import numpy as np
from PIL import Image

img = sys.argv[1]
x0, x1, y0, y1 = (int(v) for v in sys.argv[2:6])
thr, gap = 5, 3
if "--min" in sys.argv:
    thr = int(sys.argv[sys.argv.index("--min") + 1])
if "--gap" in sys.argv:
    gap = int(sys.argv[sys.argv.index("--gap") + 1])

im = Image.open(img).convert("RGB")
if im.width != 460:
    im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
a = np.asarray(im).astype(np.int16)
if "--cream" in sys.argv:
    # cream/white text and the pale blue-grey labels, without the gold art
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    bright = (r > 150) & (g > 150) & (b > 150) & ((r - b) < 70)
    kname = "cream"
else:
    bright = (a[..., 0] + a[..., 1] + a[..., 2]) > 430
    kname = "bright"
sub = bright[y0:y1, x0:x1]
rows = sub.sum(axis=1)
print("%s  size %s  %s x%d..%d y%d..%d  min %d" % (img, im.size, kname, x0, x1, y0, y1, thr))
run, blanks = None, 0
for i, c in enumerate(rows):
    y = y0 + i
    if c >= thr:
        if run is None:
            run = y
        blanks = 0
    else:
        if run is not None:
            blanks += 1
            if blanks > gap:
                end = y - blanks
                seg = rows[run - y0:end - y0 + 1]
                band = sub[run - y0:end - y0 + 1]
                xs = np.nonzero(band.any(axis=0))[0]
                print("  band y %4d..%4d  h %3d  peak %3d  xline %d  x %d..%d" % (
                    run, end, end - run + 1, int(seg.max()), int(seg.sum()),
                    x0 + xs.min(), x0 + xs.max()))
                run = None
                blanks = 0
if run is not None:
    band = sub[run - y0:]
    xs = np.nonzero(band.any(axis=0))[0]
    print("  band y %4d..%4d  h %3d  (to end)  x %d..%d" % (
        run, y1 - 1, y1 - run, x0 + xs.min() if len(xs) else -1,
        x0 + xs.max() if len(xs) else -1))
