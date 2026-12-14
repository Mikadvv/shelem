from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
for name in ("sf-silver", "sf-gold", "sf-silver-clean"):
    im = Image.open(base + "\\" + name + ".png").convert("RGB")
    a = np.asarray(im).astype(int)
    H, W, _ = a.shape
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    m = (g > r + 25) & (g > b + 25) & (g > 70)
    print(name, "green px", int(m.sum()))
    if m.sum():
        ys, xs = np.nonzero(m)
        print("   bbox x %d..%d  y %d..%d  of %dx%d" % (xs.min(), xs.max(), ys.min(), ys.max(), W, H))
        print("   pct  left %.2f%% right %.2f%% top %.2f%% bottom %.2f%%"
              % (xs.min() / W * 100, xs.max() / W * 100, ys.min() / H * 100, ys.max() / H * 100))
