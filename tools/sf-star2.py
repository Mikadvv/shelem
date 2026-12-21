from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
for name in ("sf-silver", "sf-gold"):
    a = np.asarray(Image.open(base + "\\" + name + ".png").convert("RGBA")).astype(int)
    b = np.asarray(Image.open(base + "\\" + name + "-clean.png").convert("RGBA")).astype(int)
    H, W, _ = a.shape
    d = np.abs(a - b).sum(2)
    m = d > 40
    ys, xs = np.nonzero(m)
    if len(xs) == 0:
        print(name, "no diff")
        continue
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    sub = m[y0:y1 + 1, x0:x1 + 1]
    h, w = sub.shape
    yy, xx = np.nonzero(sub)
    best = (0, 0, 0)
    for cy in range(h):
        for cx in range(w):
            if not sub[cy, cx]:
                continue
            dist = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2).min()
            if dist > best[0]:
                best = (dist, cx, cy)
    r, cx, cy = best
    print(name, "art", W, H, "bbox", (x0, x1, y0, y1), "center", (cx + x0, cy + y0), "r", round(r, 2))
    print("   pct left", round((cx + x0) / W * 100, 2), "top", round((cy + y0) / H * 100, 2),
          "boxw%", round((x1 - x0 + 1) / W * 100, 2), "boxh%", round((y1 - y0 + 1) / H * 100, 2))
    for cyy in range(0, h, max(1, h // 14)):
        idx = np.nonzero(sub[cyy])[0]
        if len(idx):
            print("   y", cyy + y0, "x", idx.min() + x0, idx.max() + x0, "w", idx.max() - idx.min() + 1)
