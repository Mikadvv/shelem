import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946

ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.int16)
body = np.asarray(Image.open(BODY).convert("RGB"), dtype=np.int16)
al = np.asarray(Image.open(BODY).convert("RGBA"), dtype=np.uint8)[:, :, 3]
print("body", body.shape)

# lens in frame coords: ref x 133..222 -> frame 92..181 ; y 1225..1270 -> 279..324
pts = [(208, 1200), (208, 1285), (160, 1200), (160, 1285), (120, 1242),
       (177, 1247), (208, 1247), (265, 1247), (300, 1247)]
print("pt(ref)      | ref RGB        | body RGB       | alpha")
for (x, y) in pts:
    r = ref[y, x]
    b = body[y - BY0, x - BX0]
    a = al[y - BY0, x - BX0]
    print(f"({x:4d},{y:4d}) | {r[0]:3d},{r[1]:3d},{r[2]:3d}  | {b[0]:3d},{b[1]:3d},{b[2]:3d}  | {a:3d}")

# map of where body differs from ref inside the panel
sub = ref[BY0:BY0 + 655, BX0:BX0 + 999]
d = np.abs(sub.astype(np.int32) - body.astype(np.int32)).max(axis=2)
print("\npanel diff: max", d.max(), "mean", round(d.mean(), 2))
print("pixels with diff>40:", int((d > 40).sum()))
ys, xs = np.where(d > 40)
if len(ys):
    print("diff>40 bbox frame y", ys.min(), ys.max(), "x", xs.min(), xs.max())
# region summary by 100px bands
for y0 in range(0, 655, 100):
    band = d[y0:y0 + 100]
    print(f"  row {y0:3d}-{y0+99:3d}: >40 {int((band>40).sum()):6d}  mean {band.mean():6.2f}")
