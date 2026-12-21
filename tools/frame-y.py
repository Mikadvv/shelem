import numpy as np
from PIL import Image

g = Image.open(r"D:\shelem\backend\cmd\play\web\assets\ui-h\home-ground.jpg").convert("RGB")
a = np.asarray(g).astype(np.int16)
H, W = a.shape[:2]
print("ground", W, H)
r, gg, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
gold = (r > 120) & (gg > 90) & (r - b > 40)
print("\nbottom rows (gold count in x 120..640):")
for y in range(1250, H):
    row = gold[y, 120:640]
    print(f"  y {y:4d} ({y/H:.4f})  gold {int(row.sum()):4d}  meanR {int(r[y,120:640].mean())} "
          f"meanG {int(gg[y,120:640].mean())} meanB {int(b[y,120:640].mean())}")
print("\ntop rows (gold count in x 120..640):")
for y in range(0, 60):
    row = gold[y, 120:640]
    print(f"  y {y:4d} ({y/H:.4f})  gold {int(row.sum()):4d}")
