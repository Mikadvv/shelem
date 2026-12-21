# -*- coding: utf-8 -*-
import numpy as np
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
psd = PSDImage.open(PSD)
C = (0, 0, psd.width, psd.height)
print("idx name              bbox                 meanRGB(a>0.5)   meanA  cover%  clip")
for i, lay in enumerate(psd):
    a = np.array(lay.composite(viewport=C).convert("RGBA"), np.float32) / 255.0
    al = a[..., 3]
    m = al > 0.5
    rgb = a[..., :3][m].mean(axis=0) if m.any() else np.zeros(3)
    print("%2d %-18s %-22s %s  %.3f  %5.1f%%  %s" % (
        i, lay.name[:18], str(lay.bbox), np.round(rgb, 3), al.mean(),
        100.0 * m.mean(), getattr(lay, "clipping_layer", "?")))
