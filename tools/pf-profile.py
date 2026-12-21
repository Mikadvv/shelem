"""Row profile of the mock's wallet block: where the bars, the buttons and the card end.

    python tools/pf-profile.py y0 y1 [x0 x1]

Prints, per row, the mean RGB of the left half of the widget column, so the gold
plate / green plate / dark background bands can be read off exactly.
"""
import sys
import numpy as np
from PIL import Image

y0, y1 = int(sys.argv[1]), int(sys.argv[2])
x0, x1 = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (60, 200)
a = np.asarray(Image.open(".psd-new/mock-profile.jpg").convert("RGB")).astype(np.int32)

prev = None
for y in range(y0, y1):
    px = a[y, x0:x1].mean(axis=0)
    r, g, b = px
    kind = "gold" if (r > 120 and r - b > 40) else ("green" if g - r > 20 and g > 90 else "dark")
    tag = f"{kind:5s}"
    if tag != prev:
        print(f"  ---- y {y:3d}: {tag} rgb {r:5.0f},{g:5.0f},{b:5.0f}")
        prev = tag
