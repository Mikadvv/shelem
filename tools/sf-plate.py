"""Three measurements on the seat art:

1. the alpha of the shipped plate field (is his plate fully opaque?)
2. the name ink his own art carries — its box, so the live name can be sized to
   match instead of guessed
3. how the plate's field varies inside the name's rectangle (rows/columns), to
   decide the right fill for erasing the printed name without a scar
"""
import numpy as np
from PIL import Image

FRAME = r"D:\shelem\استایل جدید\frame.png"
ORIGIN = {"gold": (267, 521), "silver": (824, 522)}
TEXT = {"gold": (170, 411, 271, 463), "silver": (184, 411, 254, 462)}
SHIP = {"gold": r"D:\shelem\backend\cmd\play\web\assets\ui-t\sf-gold.png",
        "silver": r"D:\shelem\backend\cmd\play\web\assets\ui-t\sf-silver.png"}
CANVAS_W, CANVAS_H = 415, 471

fa = np.asarray(Image.open(FRAME).convert("RGB")).astype(np.float64)

for name in ("gold", "silver"):
    ox, oy = ORIGIN[name]
    x0, y0, x1, y1 = TEXT[name]
    print(f"=== {name}")
    # --- 1. shipped alpha over the plate field (just right of the text box)
    sa = np.asarray(Image.open(SHIP[name]))
    al = sa[..., 3]
    band = al[y0:y1, x1 + 4:min(CANVAS_W, x1 + 60)]
    print(f"    shipped plate alpha  min={band.min()} mean={band.mean():.1f} max={band.max()}"
          f"  (n={band.size})")
    # --- 2. his name ink
    sub = fa[oy + y0:oy + y1, ox + x0:ox + x1]
    lum = 0.299 * sub[..., 0] + 0.587 * sub[..., 1] + 0.114 * sub[..., 2]
    ink = lum > 150
    if ink.sum() < 10:
        print("    !! no bright ink found; trying lum>120")
        ink = lum > 120
    iy, ix = np.nonzero(ink)
    bx = (x0 + ix.min(), y0 + iy.min(), x0 + ix.max(), y0 + iy.max())
    print(f"    name ink n={ink.sum()} canvas box={bx} size={bx[2]-bx[0]+1}x{bx[3]-bx[1]+1}"
          f" centre=({(bx[0]+bx[2])/2:.1f},{(bx[1]+bx[3])/2:.1f})"
          f" frac x={(bx[0]+bx[2])/2/CANVAS_W*100:.2f}% y={(bx[1]+bx[3])/2/CANVAS_H*100:.2f}%")
    print(f"      ink of canvas W: width={(bx[2]-bx[0]+1)/CANVAS_W*100:.2f}%"
          f" height={(bx[3]-bx[1]+1)/CANVAS_H*100:.2f}%  height in W units="
          f"{(bx[3]-bx[1]+1)/CANVAS_W:.5f}W")
    # --- 3. the plate's field variation outside the ink, per row and per column
    plate = ~ink
    rows = []
    for yy in range(ink.shape[0]):
        sel = plate[yy]
        if sel.sum() > 8:
            v = lum[yy][sel]
            rows.append((y0 + yy, v.mean(), v.std()))
    print("    plate rows (canvas y, mean lum, std):")
    for r in rows[::6]:
        print("      %3d  %6.2f  %5.2f" % r)
    cols = []
    for xx in range(ink.shape[1]):
        sel = plate[:, xx]
        if sel.sum() > 8:
            v = lum[:, xx][sel]
            cols.append((x0 + xx, v.mean()))
    print("    plate cols (canvas x, mean lum):",
          " ".join("%d:%.0f" % c for c in cols[::8]))
    print(f"    full plate field: mean={lum[plate].mean():.2f} std={lum[plate].std():.2f}"
          f" p5={np.percentile(lum[plate],5):.1f} p95={np.percentile(lum[plate],95):.1f}")
