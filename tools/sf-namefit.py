"""Measure the ink of the live-drawn name in a capture, so its size can be set to
his own printed name's ink (gold 90x41 canvas px, silver 59x40)."""
import sys
import numpy as np
from PIL import Image

cap = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\.psd-new\cap-seat4.png"
a = np.asarray(Image.open(cap).convert("RGB")).astype(np.float64)
H, W = a.shape[:2]
print("capture", W, "x", H, " (dpr 2 -> CSS", W // 2, "x", H // 2, ")")
lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
# name slots in CSS px -> capture px (x2)
boxes = {
    "s2 yar":  (202.29, 262.60, 234.66, 281.18),
    "s1 rast": (306.77 + 0.12062 * 430, 339.66 + 0.28362 * 430,
                306.77 + 0.12062 * 430 + 0.05856 * 430, 339.66 + 0.28362 * 430 + 0.04320 * 430),
    "mine shoma": (152.83 + 0.11503 * 430, 598.53 + 0.28362 * 430,
                   152.83 + 0.11503 * 430 + 0.07529 * 430, 598.53 + 0.28362 * 430 + 0.04320 * 430),
}
for tag, (x0, y0, x1, y1) in boxes.items():
    X0, Y0, X1, Y1 = [int(round(v * 2)) for v in (x0, y0, x1, y1)]
    sub = lum[Y0:Y1, X0:X1]
    sat = a[Y0:Y1, X0:X1, 0] - a[Y0:Y1, X0:X1, 2]
    ink = (sub > 150) & (sat < 40)          # white letters, not the gold plate rim
    if ink.sum() < 5:
        print(f"{tag:11s} no ink (n={ink.sum()}) box=({X0},{Y0})-({X1},{Y1})")
        continue
    iy, ix = np.nonzero(ink)
    w = (ix.max() - ix.min() + 1) / 2
    h = (iy.max() - iy.min() + 1) / 2
    print(f"{tag:11s} ink n={ink.sum():4d} {w:.1f} x {h:.1f} CSS px"
          f"  (= {w*2/415*1.0:.3f} of the 415 canvas in width-units: h {h/0.29976:.1f} design px)"
          f"  cap box=({X0},{Y0})")
print("\nhis printed name: ink 90x41 canvas px (gold), 59x40 (silver)")
print("  -> in CSS px at W=430: 41 canvas px = %.2f px" % (41 * 430 * 0.28932 / 415))
