import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946

ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.int16)
body = np.asarray(Image.open(BODY).convert("RGB"), dtype=np.int16)
sub = ref[BY0:BY0 + 655, BX0:BX0 + 999]

# region of interest in FRAME coords
y0, y1, x0, x1 = 205, 375, 30, 240
R = sub[y0:y1, x0:x1]
B = body[y0:y1, x0:x1]
d = np.abs(R.astype(np.int32) - B.astype(np.int32)).max(axis=2)

print("=== diff map (frame x %d..%d, y %d..%d); '#' diff>3, '.' same, cell=4px ===" % (x0, x1, y0, y1))
for yy in range(0, R.shape[0], 4):
    row = ""
    for xx in range(0, R.shape[1], 4):
        blk = d[yy:yy + 4, xx:xx + 4]
        row += "#" if blk.max() > 3 else ("+" if blk.max() > 0 else ".")
    print("y%3d %s" % (y0 + yy, row))

lum = (lambda a: a @ np.array([0.299, 0.587, 0.114], dtype=np.int16))
LR, LB = lum(R), lum(B)
print("\n=== luminance means, 8px cells: ref | body ===")
for yy in range(0, R.shape[0], 8):
    rr = " ".join("%3d" % int(LR[yy:yy + 8, xx:xx + 8].mean()) for xx in range(0, R.shape[1], 8))
    bb = " ".join("%3d" % int(LB[yy:yy + 8, xx:xx + 8].mean()) for xx in range(0, R.shape[1], 8))
    print("y%3d  R %s\n      B %s" % (y0 + yy, rr, bb))

ys, xs = np.where(d > 3)
print("\nchanged bbox FRAME y %d..%d x %d..%d  (ref y %d..%d x %d..%d)" % (
    y0 + ys.min(), y0 + ys.max(), x0 + xs.min(), x0 + xs.max(),
    y0 + ys.min() + BY0, y0 + ys.max() + BY0, x0 + xs.min() + BX0, x0 + xs.max() + BX0))
print("changed px:", len(ys))
cb = B[ys, xs]
print("changed body RGB mean", cb.mean(axis=0).round(1), " lum mean %.1f" % lum(cb).mean())
# surrounding untouched body field (just outside the changed bbox, inside ring)
ring = B[ys.min() - 10:ys.max() + 10, xs.min() - 10:xs.max() + 10]
m = np.ones(ring.shape[:2], bool)
m[10:-10, 10:-10] = False
print("untouched ring field lum mean %.1f std %.1f" % (lum(ring)[m].mean(), lum(ring)[m].std()))
