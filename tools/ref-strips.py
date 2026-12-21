import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
im = Image.open(REF).convert("RGB")
a = np.asarray(im, dtype=np.float32)
lum = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

# cartouche + the quick lens + the grey line, one strip each, stacked
strips = [("cartouche", (430, 1180, 730, 1300)),
          ("quicklens", (95, 1155, 275, 1330)),
          ("greyline", (330, 1060, 730, 1140))]
Z = 3
parts = []
for name, (x0, y0, x1, y1) in strips:
    c = im.crop((x0, y0, x1, y1))
    c = c.resize((c.width * Z, c.height * Z), Image.NEAREST)
    parts.append((name, c))
print("strip sizes:", [(n, c.size) for n, c in parts])
W = max(c.width for _, c in parts)
H = sum(c.height for _, c in parts) + 10 * (len(parts) - 1)
out = Image.new("RGB", (W, H), (255, 0, 255))
y = 0
for _, c in parts:
    out.paste(c, (0, y)); y += c.height + 10
out.save(r"D:\shelem\.psd-new\ref-strips.png")
print("wrote ref-strips.png", out.size)
for name, (x0, y0, x1, y1) in strips:
    print(name, "x%d..%d y%d..%d" % (x0, x1, y0, y1))

print("\ncartouche ascii (x 430..730 step 6, y 1180..1300 step 5)  .=<60 -=<120 +=<180 #>=180")
for y in range(1180, 1300, 5):
    row = ""
    for x in range(430, 730, 6):
        v = lum[y, x]
        row += "." if v < 60 else ("-" if v < 120 else ("+" if v < 180 else "#"))
    print("y%4d %s" % (y, row))

print("\nsample colours:")
for (x, y) in [(455, 1240), (500, 1240), (530, 1240), (600, 1240), (640, 1240),
               (690, 1240), (548, 1195), (548, 1285), (448, 1240), (447, 1195),
               (355, 1100), (400, 1100), (330, 1100)]:
    print("  (%3d,%4d) = #%02x%02x%02x" % (x, y, *[int(v) for v in a[y, x]]))
