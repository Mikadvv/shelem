from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
im = Image.open(base + "\\sf-silver.png").convert("RGB")
a = np.asarray(im).astype(int)
H, W, _ = a.shape
r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
m = (g > r + 25) & (g > b + 25) & (g > 70)
B = 6
print("green mask of sf-silver.png, 1 char = %dpx, cols = x/6, rows = y/6" % B)
for j in range(0, H, B):
    row = ""
    for i in range(0, W, B):
        blk = m[j:j + B, i:i + B]
        row += "#" if blk.mean() > 0.5 else ("+" if blk.any() else ".")
    print("%3d %s" % (j, row))
# tight green blob near the top-right: look at connected-ish region x>250 y<120
sub = m[0:130, 250:415]
ys, xs = np.nonzero(sub)
print("top-right green count", len(xs))
if len(xs):
    print("   bbox x %d..%d y %d..%d" % (xs.min() + 250, xs.max() + 250, ys.min(), ys.max()))
