# -*- coding: utf-8 -*-
"""Ring geometry: for each seat window, the widest dark chord == the ring."""
from PIL import Image

REF = r"D:\shelem\استایل جدید\Gemini_Generated_Image (7).png"
im = Image.open(REF).convert("RGB")
W, H = im.size
px = im.load()

# assumed centres as fractions of W (sheet space)
SEATS = [("s2", 0.500, 0.406), ("s3", 0.153, 0.786), ("s1", 0.845, 0.786),
         ("own", 0.499, 1.162)]
R = 118  # half window


def dark(x, y, thr):
    r, g, b = px[x, y]
    return (r + g + b) / 3.0 < thr


for thr in (95, 110):
    print("== threshold luma < %d ==" % thr)
    for name, fx, fy in SEATS:
        cx = int(fx * W); cy = int(fy * W)
        x0, x1 = max(0, cx - R), min(W, cx + R)
        y0, y1 = max(0, cy - R), min(H, cy + R)
        best_w = best_x = None
        for y in range(y0, y1):
            xs = [x for x in range(x0, x1) if dark(x, y, thr)]
            if xs and (best_w is None or xs[-1] - xs[0] > best_w):
                best_w = xs[-1] - xs[0]; best_x = (xs[0], xs[-1], y)
        best_h = best_y = None
        for x in range(x0, x1):
            ys = [y for y in range(y0, y1) if dark(x, y, thr)]
            if ys and (best_h is None or ys[-1] - ys[0] > best_h):
                best_h = ys[-1] - ys[0]; best_y = (ys[0], ys[-1], x)
        print(" %-4s widest chord w=%s at %s -> dW=%.4f cx=%.1f | tallest h=%s at %s -> dW=%.4f cy=%.1f"
              % (name, best_w, best_x, (best_w or 0) / W,
                 (best_x[0] + best_x[1]) / 2.0 if best_x else 0,
                 best_h, best_y, (best_h or 0) / W,
                 (best_y[0] + best_y[1]) / 2.0 if best_y else 0))
    print()

# own ring: glow (non-grey, dark or bright-yellow) bbox in its window
cx = int(0.499 * W); cy = int(1.162 * W)
xs = []; ys = []
for y in range(cy - 130, cy + 130):
    for x in range(cx - 130, cx + 130):
        r, g, b = px[x, y]
        l = (r + g + b) / 3.0
        glow = (r > 140 and g > 110 and b < 110) or l < 95
        if glow:
            xs.append(x); ys.append(y)
print("own glow+dark bbox x %d..%d y %d..%d  -> cx=%.1f cy=%.1f  d=%.1f (%.4fW) dh=%.1f"
      % (min(xs), max(xs), min(ys), max(ys), (min(xs) + max(xs)) / 2.0,
         (min(ys) + max(ys)) / 2.0, max(xs) - min(xs), (max(xs) - min(xs)) / W,
         max(ys) - min(ys)))
