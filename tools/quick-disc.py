# -*- coding: utf-8 -*-
"""True extent of the quick lens' dark disc (threshold, no fitting)."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
a = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
lum = a.mean(axis=2)
Y0, Y1, X0, X1 = 1100, 1380, 60, 360
sub = lum[Y0:Y1 + 1, X0:X1 + 1]
print("box", X1 - X0 + 1, "x", Y1 - Y0 + 1)

for th in (45, 50, 55, 60, 65):
    dark = sub < th
    # keep the largest blob: label by simple flood from the plate centre
    from collections import deque
    cy0, cx0 = 1241 - Y0, 200 - X0
    if not dark[cy0, cx0]:
        ys, xs = np.where(dark)
        i = np.argmin((ys - cy0) ** 2 + (xs - cx0) ** 2)
        cy0, cx0 = ys[i], xs[i]
    seen = np.zeros_like(dark, bool)
    q = deque([(cy0, cx0)])
    seen[cy0, cx0] = True
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < dark.shape[0] and 0 <= nx < dark.shape[1] and dark[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    ys, xs = np.where(seen)
    print("th<%d : blob %5d px  ref x %d..%d  y %d..%d  centre (%.1f, %.1f)  rx %.1f ry %.1f" %
          (th, int(seen.sum()), xs.min() + X0, xs.max() + X0, ys.min() + Y0, ys.max() + Y0,
           (xs.min() + xs.max()) / 2 + X0, (ys.min() + ys.max()) / 2 + Y0,
           (xs.max() - xs.min()) / 2, (ys.max() - ys.min()) / 2))
