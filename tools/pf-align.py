"""Which row of `a` does row 0 of `b` show?  (best-matching vertical offset)

    python tools/pf-align.py a.png b.png [band] [maxshift]
"""
import sys
import numpy as np
from PIL import Image

a = np.asarray(Image.open(sys.argv[1]).convert("L")).astype(np.float32)
b = np.asarray(Image.open(sys.argv[2]).convert("L")).astype(np.float32)
band = int(sys.argv[3]) if len(sys.argv) > 3 else 120
maxs = int(sys.argv[4]) if len(sys.argv) > 4 else a.shape[0] - band
best = None
probe = b[:band]
for s in range(0, min(maxs, a.shape[0] - band)):
    d = np.abs(a[s:s + band] - probe).mean()
    if best is None or d < best[1]:
        best = (s, d)
# a coarse map of the diff for the printed rows
print("a", a.shape, "b", b.shape, "-> b row 0 == a row", best[0], " (mean abs diff %.2f)" % best[1])
rows = [0, 100, 200, 300, 400, 500, 600]
for s in rows:
    if s + band <= a.shape[0]:
        print("  shift %3d: %.2f" % (s, np.abs(a[s:s + band] - probe).mean()))
