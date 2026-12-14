# -*- coding: utf-8 -*-
"""Interior alpha + emerald position for the profile PSD frame layers.

    python tools/frames-probe2.py
"""
import numpy as np
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
psd = PSDImage.open(PSD)
layers = list(psd)

for i in (2, 3, 4, 1):
    lay = layers[i]
    a = np.array(lay.numpy(), np.float32)
    if a.max() > 2:
        a /= 255.0
    al = a[..., 3]
    ys, xs = np.where(al > 0.05)
    ty0, ty1, tx0, tx1 = ys.min(), ys.max(), xs.min(), xs.max()
    h, w = ty1 - ty0 + 1, tx1 - tx0 + 1
    # interior: a box 25% inside the tight box
    iy0, iy1 = ty0 + h // 4, ty1 - h // 4
    ix0, ix1 = tx0 + w // 4, tx1 - w // 4
    box = al[iy0:iy1, ix0:ix1]
    print(f"[{i}] {lay.name} tight {w}x{h}  interior alpha mean={box.mean():.3f} "
          f"p99={np.percentile(box,99):.3f} max={box.max():.3f} opaque%={100*(box>0.5).mean():.1f}")
    rgb = a[..., :3]
    # emerald: green dominant, dark-ish, not gold
    g = (al > 0.5) & (rgb[..., 1] > rgb[..., 0] + 0.03) & (rgb[..., 1] > rgb[..., 2] + 0.05)
    if g.sum() > 200:
        gy, gx = np.where(g)
        # split into clusters by column thirds
        cols = np.array_split(np.argsort(gx), 8)
        segs = []
        last_end = -99
        for grp in cols:
            x0, x1 = gx[grp].min(), gx[grp].max()
            if x0 > last_end + 25:
                segs.append([x0, x1])
            else:
                segs[-1][1] = max(segs[-1][1], x1)
            last_end = x1
        for x0, x1 in segs:
            sel = (gx >= x0) & (gx <= x1)
            print(f"      emerald x {x0-tx0}..{x1-tx0}  y {gy[sel].min()-ty0}..{gy[sel].max()-ty0} "
                  f"(of {w}x{h}) n={sel.sum()}")
    else:
        print("      no emerald")
    # rail thickness at 25%/75% across, both axes
    for frac in (0.25, 0.5, 0.75):
        x = int(tx0 + w * frac)
        y = int(ty0 + h * frac)
        col = al[:, x][ty0:ty1 + 1] > 0.05
        row = al[y, :][tx0:tx1 + 1] > 0.05
        top = np.argmax(~col) if (~col).any() else -1
        bot = np.argmax(~col[::-1]) if (~col[::-1]).any() else -1
        left = np.argmax(~row) if (~row).any() else -1
        right = np.argmax(~row[::-1]) if (~row[::-1]).any() else -1
        print(f"      at {frac:.2f}: top={top} bottom={bot} left={left} right={right} "
              f"opaque_cols={100*col.mean():.0f}% opaque_rows={100*row.mean():.0f}%")
