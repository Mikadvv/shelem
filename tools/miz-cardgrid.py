from PIL import Image
import numpy as np, os

p = r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-card.png"
im = Image.open(p).convert("RGBA")
a = np.array(im)
print("card", im.size)
h, w = a.shape[:2]
for name, q in (("L007", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-bar.png"),
                ("L025", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-dot-on.png"),
                ("L017", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-ring.png"),
                ("L008", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-chip-teal.png"),
                ("L009", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-chip-gold.png"),
                ("L021", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-plaque.png"),
                ("L022", r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-badge.png")):
    q2 = Image.open(q).convert("RGBA")
    aa = np.array(q2)
    m = aa[..., 3] > 24
    ys, xs = np.nonzero(m)
    print(f"{name} {q2.size} cov {m.mean():.3f} ink x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()} mean {aa[...,:3][m].mean(axis=0).round(0).astype(int).tolist()}")

GRID_C, GRID_R = 10, 7
print("\ncard grid (rows = y bands, cols = x bands), value = mean RGB of opaque px")
for r in range(GRID_R):
    y0, y1 = r * h // GRID_R, (r + 1) * h // GRID_R
    line = []
    for c in range(GRID_C):
        x0, x1 = c * w // GRID_C, (c + 1) * w // GRID_C
        blk = a[y0:y1, x0:x1]
        mm = blk[..., 3] > 24
        if mm.sum() < 6:
            line.append("   ---   ")
        else:
            v = blk[..., :3][mm].mean(axis=0).round(0).astype(int)
            line.append("%3d,%3d,%3d" % tuple(v))
    print(f"y{y0:4d}-{y1:4d} " + "|".join(line))
