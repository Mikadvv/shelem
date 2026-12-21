import json, os, glob
from PIL import Image
import numpy as np

root = r"D:\shelem\.psd-miz"
lay = json.load(open(os.path.join(root, "layers.json"), encoding="utf-8"))
if isinstance(lay, dict):
    lay = lay.get("layers", lay.get("items", []))
print("n layers:", len(lay))
for L in lay:
    if not isinstance(L, dict):
        continue
    name = L.get("name", "?")
    if L.get("visible") is False:
        continue
    f = L.get("file") or L.get("png") or ""
    p = f if os.path.isabs(f) else os.path.join(root, os.path.basename(f))
    if not p or not os.path.exists(p):
        cand = glob.glob(os.path.join(root, "L*.png"))
        continue
    im = Image.open(p).convert("RGBA")
    a = np.array(im)
    al = a[..., 3]
    m = al > 24
    if m.sum() == 0:
        print(f"{os.path.basename(p):44s} empty")
        continue
    mean = a[..., :3][m].mean(axis=0).round(0).astype(int).tolist()
    ys, xs = np.nonzero(m)
    print(f"{os.path.basename(p):44s} {im.size} alpha>{24}: {m.sum():7d} bbox x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()} mean {mean}  [{name}]")
