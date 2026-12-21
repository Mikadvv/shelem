# -*- coding: utf-8 -*-
"""Dump the PSD layer table and render individual layers for inspection."""
import os
import sys
import numpy as np
from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
SCR = r"D:\shelem\docs\screens"
psd = PSDImage.open(PSD)
print("canvas %dx%d  layers %d" % (psd.width, psd.height, len(list(psd))))
rows = []
for i, l in enumerate(psd):
    try:
        b = l.bbox
    except Exception:
        b = None
    rows.append((i, l.name, l.kind, b, l.visible, getattr(l, "opacity", None)))
for i, name, kind, b, vis, op in rows:
    print("%2d  %-22s %-8s bbox=%s vis=%s op=%s" % (i, name[:22], kind, b, vis, op))

which = [int(x) for x in sys.argv[1:]] or [25]
for i in which:
    l = rows[i][0]
    lay = list(psd)[i]
    try:
        arr = lay.numpy()          # (h,w,4) float 0..1, RGBA premultiplied?
    except Exception as e:
        print("layer", i, "numpy failed", e)
        continue
    a = np.array(arr, np.float32)
    if a.max() > 2:
        a /= 255.0
    rgb, al = a[..., :3], a[..., 3]
    if rgb[al > 0.02].max() > 0 and al.max() > 0:
        # psd-tools returns straight (non-premultiplied) RGBA
        pass
    b = lay.bbox
    print("layer %d %s arr %s bbox %s alpha max %.3f" % (i, rows[i][1], a.shape, b, al.max()))
    m = al > 0.02
    ys, xs = np.where(m)
    if len(ys) == 0:
        print("  empty")
        continue
    print("  ink y %d..%d  x %d..%d (%dx%d)" % (ys.min(), ys.max(), xs.min(), xs.max(),
                                                xs.max() - xs.min() + 1, ys.max() - ys.min() + 1))
    crop = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    yy, xx = np.mgrid[0:crop.shape[0], 0:crop.shape[1]]
    ck = (((yy // 10) + (xx // 10)) % 2).astype(np.float32)
    g = 0.18 + 0.16 * ck
    bg = np.dstack([g, g, g])
    out = np.dstack([crop[..., :3] * crop[..., 3:4] + bg * (1 - crop[..., 3:4]), np.ones_like(crop[..., :1])])
    p = os.path.join(SCR, "layer-%d.png" % i)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), "RGBA").save(p, optimize=True)
    print("  ->", p, os.path.getsize(p), "B")
