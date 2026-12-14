import numpy as np
from PIL import Image

src = r"D:\shelem\backend\cmd\play\web\assets\ui-p\pf-card-ring.png"
a = np.array(Image.open(src).convert("RGBA")).astype(np.float32) / 255.0
H, W = a.shape[:2]
print("ring", W, H)

# 1) is the top band row-constant in x?  compare each row to itself across clean cols
def rowprof(r, c0, c1):
    return a[r, c0:c1, :3].mean(axis=0)

clean = [(r, rowprof(r, 130, 285)) for r in range(0, 100, 10)]
base = clean[0][1]
print("\n-- top band, cols130..285 vs row0 (maxabs diff per row) --")
for r, p in clean:
    print(r, round(float(np.abs(p - base).max()), 4))

# 2) vertical constancy of the left rail (cols 0..52) between clean row bands
print("\n-- left rail column constancy: col median over rows 60..150 vs 300..380 --")
for c in range(0, 54, 4):
    m1 = np.median(a[60:150, c, :3], axis=0)
    m2 = np.median(a[300:380, c, :3], axis=0)
    print(c, np.round(m1, 3), np.round(m2, 3), round(float(np.abs(m1 - m2).max()), 3))

# 3) exact gold/ink bbox of the leftovers in the crest + tab zones
def mask_ink(sub):
    r, g, b = sub[..., 0], sub[..., 1], sub[..., 2]
    gold = (r > 0.35) & (r > g * 1.05) & (g > b * 0.9)
    return gold

print("\n-- leftovers, top band rows 0..110, cols 280..800 --")
sub = a[0:110, 280:800]
gold = mask_ink(sub)
cols = gold.any(axis=0)
runs, s = [], None
for i, v in enumerate(cols):
    if v and s is None:
        s = i
    if not v and s is not None:
        runs.append((280 + s, 280 + i - 1)); s = None
if s is not None:
    runs.append((280 + s, 280 + 799))
print("gold col runs:", runs)
for c0, c1 in runs:
    rr = gold[:, c0 - 280:c1 - 280 + 1].any(axis=1)
    idx = np.where(rr)[0]
    print("  ", c0, c1, "rows", int(idx.min()), int(idx.max()))

# 4) diamonds: gold outside the rail (cols 0..252 / 543..795) at rows 140..300
print("\n-- diamond zones --")
for x0, x1 in ((0, 260), (535, 795)):
    sub = a[140:300, x0:x1]
    gold = mask_ink(sub)
    rr = gold.any(axis=1)
    idx = np.where(rr)[0]
    print("  x", x0, x1, "gold rows", (int(idx.min()) + 140, int(idx.max()) + 140) if len(idx) else None,
          "count", int(gold.sum()))

# 5) bottom band ornaments
sub = a[320:409, 260:560]
print("\n-- bottom band centre gold count:", int(mask_ink(sub).sum()))
