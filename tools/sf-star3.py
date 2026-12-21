from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
for name in ("sf-silver", "sf-gold"):
    a = np.asarray(Image.open(base + "\\" + name + ".png").convert("RGBA")).astype(int)
    H, W, _ = a.shape
    rgb = a[:, :, :3]
    mx = rgb.max(2)
    mn = rgb.min(2)
    bright = mx > 150
    greyish = (mx - mn) < 60
    m = bright & greyish
    # restrict to the star neighbourhood (left arm to right arm, top point to bottom)
    reg = np.zeros_like(m)
    reg[382:471, 88:188] = True
    m = m & reg
    ys, xs = np.nonzero(m)
    print(name, "pixels", len(xs), "bbox", (xs.min(), xs.max(), ys.min(), ys.max()) if len(xs) else None)
    if len(xs) == 0:
        continue
    # correct distance transform
    yy, xx = np.nonzero(m)
    best = (0, 0, 0)
    for cy in range(ys.min(), ys.max() + 1):
        for cx in range(xs.min(), xs.max() + 1):
            if not m[cy, cx]:
                continue
            dist = np.sqrt((yy - cy) ** 2 + (xx - cx) ** 2).min()
            if dist > best[0]:
                best = (dist, cx, cy)
    r, cx, cy = best
    print("   inscribed circle: centre", (cx, cy), "r", round(r, 2),
          "-> pct left", round(cx / W * 100, 2), "top", round(cy / H * 100, 2))
    # widest row (arm span)
    widths = [(np.nonzero(m[y])[0].max() - np.nonzero(m[y])[0].min() + 1, y, np.nonzero(m[y])[0].min(), np.nonzero(m[y])[0].max())
              for y in range(ys.min(), ys.max() + 1) if m[y].any()]
    print("   widest row:", max(widths))
