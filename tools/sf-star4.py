from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
for name in ("sf-silver", "sf-gold"):
    a = np.asarray(Image.open(base + "\\" + name + ".png").convert("RGB")).astype(int)
    b = np.asarray(Image.open(base + "\\" + name + "-clean.png").convert("RGB")).astype(int)
    H, W, _ = a.shape
    d = np.abs(a - b).sum(2)
    m = d > 25
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    print(name, "mask px", m.sum(), "bbox", (x0, x1, y0, y1))
    # ascii render of the mask, 2px per char
    for y in range(y0, y1 + 1, 3):
        row = "".join("#" if m[y, x:x + 3].any() else "." for x in range(x0, x1 + 1, 3))
        print("  %3d %s" % (y, row))
    # inscribed circle: distance to nearest NON-mask pixel
    ny, nx = np.nonzero(~m)
    yy, xx = np.nonzero(m)
    best = (0, 0, 0)
    for cy, cx in zip(yy, xx):
        dist = np.sqrt((ny - cy) ** 2 + (nx - cx) ** 2).min()
        if dist > best[0]:
            best = (dist, cx, cy)
    r, cx, cy = best
    print("  inscribed centre", (cx, cy), "r", round(r, 2),
          "-> pct left", round(cx / W * 100, 2), "top", round(cy / H * 100, 2),
          "diam%", round(2 * r / W * 100, 2))
