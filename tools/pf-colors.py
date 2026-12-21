"""Bounding boxes of the colour classes inside a rect -- one pass, several answers.

    python tools/pf-colors.py <image> x0 y0 x1 y1

Reports gold / teal / green / blue / bright bboxes.  Images are scaled to 460 wide first.
"""
import sys
import numpy as np
from PIL import Image

img = sys.argv[1]
x0, y0, x1, y1 = (int(v) for v in sys.argv[2:6])
im = Image.open(img).convert("RGB")
if im.width != 460:
    im = im.resize((460, round(im.height * 460 / im.width)), Image.LANCZOS)
a = np.asarray(im).astype(np.int16)
sub = a[y0:y1, x0:x1]
r, g, b = sub[..., 0], sub[..., 1], sub[..., 2]
cls = {
    "gold":   (r > 130) & (g > 95) & (b < 140) & ((r - b) > 40),
    "teal":   (g > r + 18) & (g > b + 12) & (g > 70) & (b > 60),
    "green":  (g > r + 25) & (g > 95) & (g > b + 15),
    "blue":   (b > r + 40) & (b > 120) & (b > g + 25),
    "bright": (r + g + b) > 430,
}
print("%s  %s  rect x%d..%d y%d..%d" % (img, im.size, x0, x1, y0, y1))
for name, m in cls.items():
    ys, xs = np.nonzero(m)
    if len(xs) < 12:
        print("  %-6s none (%d px)" % (name, len(xs)))
        continue
    print("  %-6s x %3d..%3d  y %3d..%3d   w %3d h %3d  %d px" % (
        name, x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max(),
        xs.max() - xs.min() + 1, ys.max() - ys.min() + 1, len(xs)))
