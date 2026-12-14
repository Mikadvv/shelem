# -*- coding: utf-8 -*-
"""Probe the profile PSD's open frame layers: tight alpha box, rail thickness at
each mid-edge, interior transparency, gold coverage and any white-under-alpha.

    python tools/frames-probe.py [indices...]      # default 24 25 26 27
"""
import sys
import numpy as np
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
idx = [int(v) for v in sys.argv[1:]] or [24, 25, 26, 27]

psd = PSDImage.open(PSD)
layers = list(psd)
for i in idx:
    lay = layers[i]
    box = tuple(lay.bbox)
    a = np.array(lay.numpy(), np.float32)
    if a.max() > 2:
        a /= 255.0
    H, W = a.shape[:2]
    al = a[..., 3]
    m = al > 0.05
    ys, xs = np.where(m)
    if not len(ys):
        print(i, lay.name, "EMPTY")
        continue
    ty0, ty1, tx0, tx1 = ys.min(), ys.max(), xs.min(), xs.max()
    cy, cx = (ty0 + ty1) // 2, (tx0 + tx1) // 2
    def run(vec):
        n = 0
        for v in vec:
            if v > 0.05:
                n += 1
            else:
                break
        return n
    t_top = run(al[:, cx][ty0:ty1 + 1])
    t_bot = run(al[:, cx][ty1::-1])
    t_left = run(al[cy, :][tx0:tx1 + 1])
    t_right = run(al[cy, :][tx1::-1])
    rgb = a[..., :3]
    gold = m & (rgb[..., 0] - rgb[..., 2] > 0.15) & (rgb[..., 1] - rgb[..., 2] > 0.08)
    white = m & (rgb.min(axis=2) > 0.93) & (al > 0.5)
    # interior transparency: how much of the middle box is transparent
    ibox = al[ty0 + t_top + 6:ty1 - t_bot - 5, tx0 + t_left + 6:tx1 - t_right - 5]
    clear = float((ibox < 0.05).mean()) if ibox.size else 0.0
    print(f"[{i}] {lay.name}  canvas{box}  tight=({tx0},{ty0},{tx1},{ty1}) "
          f"{tx1-tx0+1}x{ty1-ty0+1}  rail t/b/l/r={t_top}/{t_bot}/{t_left}/{t_right} "
          f"gold={100*gold.sum()/max(1,m.sum()):.0f}% white-under-alpha={white.sum()} "
          f"interior-clear={100*clear:.0f}%")
