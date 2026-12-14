import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
lum = ref @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

# cartouche ink, strictly inside the plate
win = (slice(1197, 1285), slice(447, 653))
m = lum[win] > 110
ys, xs = np.where(m)
print("cartouche ink bbox ref x %d..%d (%d wide) y %d..%d (%d tall) centre (%.1f, %.1f)"
      % (447 + xs.min(), 447 + xs.max(), xs.max() - xs.min() + 1,
         1197 + ys.min(), 1197 + ys.max(), ys.max() - ys.min() + 1,
        447 + (xs.min() + xs.max()) / 2, 1197 + (ys.min() + ys.max()) / 2))
core = ref[win][m]
print("cartouche ink colour: mean #%02x%02x%02x  brightest #%02x%02x%02x"
      % (*core.mean(0).astype(int), *core[core @ np.array([1, 1, 1.]).T == core.sum(1).max()][0].astype(int)))
plate = ref[win][lum[win] < 60]
print("plate colour: mean #%02x%02x%02x" % tuple(plate.mean(0).astype(int)))

# grey line: digits only (label starts ~x450, colon ~x440)
win2 = (slice(1078, 1114), slice(365, 440))
m2 = lum[win2] > 110
ys, xs = np.where(m2)
print("\ngrey digits bbox ref x %d..%d (%d wide) y %d..%d (%d tall)"
      % (365 + xs.min(), 365 + xs.max(), xs.max() - xs.min() + 1,
         1078 + ys.min(), 1078 + ys.max(), ys.max() - ys.min() + 1))
c2 = ref[win2][m2]
print("grey digit colour: mean #%02x%02x%02x brightest #%02x%02x%02x"
      % (*c2.mean(0).astype(int), *c2[c2.sum(1) == c2.sum(1).max()][0].astype(int)))

# the colon and the label
win3 = (slice(1078, 1114), slice(438, 480))
for x in range(438, 480):
    col = lum[1078:1114, x]
    print("x%d max lum %.0f" % (x, col.max()), end="; ")
print()
lab = ref[1080:1112, 450:715]
lm = lum[1080:1112, 450:715] > 140
print("label core colour: mean #%02x%02x%02x  (%d px)" % (*lab[lm].mean(0).astype(int), int(lm.sum())))
print("background behind the label: #%02x%02x%02x" % tuple(ref[1095, 420].astype(int)))
