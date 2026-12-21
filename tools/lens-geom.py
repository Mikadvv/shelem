import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BX0, BY0 = 41, 946

ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
lum = ref @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

cx, cy = 177, 1247
print("seed lum %.1f" % lum[cy, cx])

def ray(dx, dy, limit=200, thr=72):
    x, y = cx, cy
    n = 0
    while n < limit:
        x += dx; y += dy; n += 1
        if lum[y, x] > thr:
            return n - 1, (x, y), lum[y, x]
    return n, (x, y), lum[y, x]

print("--- interior half-extents (first pixel above lum 72) ---")
for name, dx, dy in [("left", -1, 0), ("right", 1, 0), ("up", 0, -1), ("down", 0, 1)]:
    n, p, l = ray(dx, dy)
    print("%-5s %3d px -> edge at %s lum %.1f" % (name, n, p, l))

print("\n--- ring outer edge (first pixel above lum 140, gold) ---")
def ring(dx, dy, limit=260):
    x, y = cx, cy
    for n in range(1, limit + 1):
        x += dx; y += dy
        if lum[y, x] > 140:
            return n, (x, y)
    return limit, (x, y)
for name, dx, dy in [("left", -1, 0), ("right", 1, 0), ("up", 0, -1), ("down", 0, 1)]:
    n, p = ring(dx, dy)
    print("%-5s gold at +%3d -> %s" % (name, n, p))

# row/col luminance profile through the lens
print("\nrow y=1247, x 100..290 every 5px (ref x, lum):")
print(" ".join("%d:%.0f" % (x, lum[1247, x]) for x in range(100, 291, 5)))
print("\ncol x=177, y 1150..1340 every 8px:")
print(" ".join("%d:%.0f" % (y, lum[y, 177]) for y in range(1150, 1341, 8)))

# true ink bbox of the glyph inside the lens (before it was erased)
sub = lum[1190:1310, 110:250]
ink = sub > 110
ys, xs = np.where(ink)
print("\nink bbox ref x %d..%d  y %d..%d  (ink px %d)" % (110 + xs.min(), 110 + xs.max(), 1190 + ys.min(), 1190 + ys.max(), ink.sum()))
print("ink centre (%.1f, %.1f)" % (110 + xs.mean(), 1190 + ys.mean()))
