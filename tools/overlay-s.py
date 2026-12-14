# -*- coding: utf-8 -*-
"""Overlay probe: for each row panel, print the first/last device pixel row and
column where the panel's opaque art appears, and compare with the CSS box."""
from PIL import Image

SHOT = r'D:\shelem\docs\screens\s9-4.png'
im = Image.open(SHOT).convert('RGB')
sp = im.load()
W, H = im.size
SCALE = W / 430.0
print('shot %dx%d  scale %.4f px per CSS px' % (W, H, SCALE))

# rows as CSS boxes (measured in the page)
ROWS = [(41.5, 125.1, 346.4, 114.9), (41.5, 197.7, 346.4, 114.9),
        (42.7, 270.7, 346.4, 114.9), (41.5, 343.6, 346.4, 114.9)]


def coloured(x, y):
    if x < 0 or y < 0 or x >= W or y >= H:
        return False
    r, g, b = sp[x, y]
    return max(r, g, b) - min(r, g, b) > 45


for i, (x, y, w, h) in enumerate(ROWS, 1):
    y0 = int(y * SCALE)
    x0 = int(x * SCALE)
    x1 = int((x + w) * SCALE)
    # scan a column through the panel's left tray for the panel's top/bottom
    cx = x0 + int(0.06 * w * SCALE)
    ys = [yy for yy in range(max(0, y0 - 40), min(H, int((y + 2 * h) * SCALE))) if coloured(cx, yy)]
    print('row%d css y %.1f..%.1f (device %d..%d)  cx=%d  coloured y runs:'
          % (i, y, y + h, y0, y0 + int(h * SCALE), cx))
    runs = []
    cur = None
    for yy in range(max(0, y0 - 40), min(H, int((y + 2 * h) * SCALE))):
        c = coloured(cx, yy)
        if c and cur is None:
            cur = yy
        elif not c and cur is not None:
            runs.append((cur, yy - 1))
            cur = None
    if cur is not None:
        runs.append((cur, min(H, int((y + 2 * h) * SCALE)) - 1))
    print('   ', [r for r in runs if r[1] - r[0] > 2])
    # the row's own left edge: scan the row's centre line
    cy = y0 + int(h * SCALE / 2)
    xs = [xx for xx in range(0, W) if coloured(xx, cy)]
    if xs:
        print('    centre-line y=%d coloured x %d..%d' % (cy, xs[0], xs[-1]))
