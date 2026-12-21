import glob, os
from PIL import Image, ImageChops

d = r"D:\shelem\استایل جدید"
def load(p):
    return Image.open(p).convert("RGB")

target = os.path.join(d, "Gemini_Generated_Image (8).png")
t = load(target)
print("target", os.path.basename(target), t.size)
best = []
for p in glob.glob(os.path.join(d, "Gemini_Generated_Image*")):
    if p == target:
        continue
    try:
        im = load(p)
    except Exception as e:
        print("ERR", p, e)
        continue
    same = im.size == t.size
    score = None
    if same:
        diff = ImageChops.difference(im, t).convert("L")
        h = diff.histogram()
        tot = sum(h)
        score = sum(i * h[i] for i in range(256)) / tot
    best.append((score if score is not None else 1e9, im.size, os.path.basename(p), os.path.getsize(p)))
best.sort()
for s, size, name, sz in best:
    print(f"{'SAME' if s < 1e8 else '----'} diff={s:8.2f} {size} {sz:>9} {name}")
