# -*- coding: utf-8 -*-
"""Clear the detached sliver of art that a neighbouring plaque leaves at the
bottom of the lobby plaque cuts (rows below the plaque's own bottom edge)."""
import numpy as np
from PIL import Image

D = r"D:\shelem\backend\cmd\play\web\assets\ui-h"

# keep every row up to the plaque's own bottom edge, drop the foreign debris
CUT = {"h-p1.png": 168, "h-p2.png": 168, "h-p3.png": 168}

for name, keep in CUT.items():
    p = D + "\\" + name
    im = Image.open(p).convert("RGBA")
    a = np.array(im)
    before = int((a[:, :, 3] > 0).sum())
    a[keep:, :, 3] = 0
    after = int((a[:, :, 3] > 0).sum())
    Image.fromarray(a, "RGBA").save(p)
    print(name, "h=%d" % a.shape[0], "kept rows 0..%d" % (keep - 1),
          "alpha px %d -> %d" % (before, after))