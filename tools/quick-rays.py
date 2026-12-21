# -*- coding: utf-8 -*-
"""Where exactly is the quick lens rim?  Rays out of the centre, looking for the
first strong-gold pixel: that radius is the ring, at every angle."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
cy, cx = 1240.63, 210.30
strong = (a[..., 0] > 165) & (a[..., 1] > 125) & (a[..., 0] - a[..., 2] > 85)
print("angle:  first-strong-gold radius")
rows = []
for ang in range(0, 360, 15):
    t = np.radians(ang)
    hits = []
    for rr in np.arange(30, 110, 0.5):
        x = int(round(cx + rr * np.cos(t)))
        y = int(round(cy + rr * np.sin(t)))
        if strong[y, x]:
            hits.append(rr)
            break
    rows.append((ang, hits[0] if hits else None))
for ang, rr in rows:
    print("  %3d : %s" % (ang, "%.1f" % rr if rr else "-"))
vals = [rr for _, rr in rows if rr]
if vals:
    print("rim radius: min %.1f max %.1f mean %.1f" % (min(vals), max(vals), sum(vals) / len(vals)))
