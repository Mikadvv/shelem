"""Side by side: his own art and the shipped asset, over the plate + star badge,
so any scar the eraser left shows up immediately."""
import numpy as np
from PIL import Image

FRAME = r"D:\shelem\استایل جدید\frame.png"
SHIP = r"D:\shelem\backend\cmd\play\web\assets\ui-t\sf-gold.png"
ORIGIN = (267, 521)          # canvas (0,0) inside frame.png
X0, Y0, X1, Y1 = 0, 330, 300, 471

frame = Image.open(FRAME).convert("RGB")
ship = Image.open(SHIP).convert("RGBA")
a = frame.crop((ORIGIN[0] + X0, ORIGIN[1] + Y0, ORIGIN[0] + X1, ORIGIN[1] + Y1))
b = ship.crop((X0, Y0, X1, Y1))
flat = Image.new("RGB", b.size, (250, 250, 250))
flat.paste(b, (0, 0), b)
S = 3
a = a.resize((a.width * S, a.height * S), Image.NEAREST)
flat = flat.resize((flat.width * S, flat.height * S), Image.NEAREST)
out = Image.new("RGB", (a.width, a.height + flat.height + 8), (255, 0, 0))
out.paste(a, (0, 0))
out.paste(flat, (0, a.height + 8))
out.save(r"D:\shelem\.psd-new\sf-compare-plate.png")
print("frame.png (top) vs shipped sf-gold.png (bottom) ->", out.size)

# quantify the scar: the plate's flat field, its local variation in each
d = np.asarray(b.convert("RGB")).astype(np.float64)
lum = 0.299 * d[..., 0] + 0.587 * d[..., 1] + 0.114 * d[..., 2]
alpha = np.asarray(b)[..., 3]
sel = (alpha > 200)
# rows 412..460, columns 150..280 = the plate field around the erased name
for y0, y1, x0, x1, tag in ((412, 458, 150, 280, "plate field (name+slot)"),
                            (412, 458, 30, 149, "plate field (left of badge)"),
                            (400, 470, 100, 150, "star badge")):
    band = lum[y0:y1, x0:x1]
    band = band[sel[y0:y1, x0:x1]]
    if band.size:
        print(f"{tag:26s} n={band.size:5d} mean={band.mean():6.2f} std={band.std():5.2f}"
              f" min={band.min():6.1f} max={band.max():6.1f} p1={np.percentile(band,1):6.1f} p99={np.percentile(band,99):6.1f}")
g = np.asarray(a.convert("RGB")).astype(np.float64)
glum = 0.299 * g[..., 0] + 0.587 * g[..., 1] + 0.114 * g[..., 2]
# frame.png has no alpha; the plate is the dark navy area.  Report the same bands
# for reference where the pixel is dark navy (lum<110).
for y0, y1, x0, x1, tag in ((412, 458, 150, 280, "HIS plate field"),
                            (412, 458, 30, 149, "HIS plate (left)")):
    band = glum[y0:y1 - (330), x0:x1] if False else glum[y0 - Y0:y1 - Y0, x0:x1]
    print(f"{tag:26s} n={band.size:5d} mean={band.mean():6.2f} std={band.std():5.2f} (all pixels incl. felt)")
