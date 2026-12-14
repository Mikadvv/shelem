import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
SX, SY, SW, SH, K = 14.55, 308.94, 400.92, 314.13, 2.0
mx = lambda x: (SX + (x - 37) / 1007 * SW) * K
my = lambda y: (SY + (y - 812) / 789 * SH) * K

app = Image.open(SHOT).convert("RGB")
ref = Image.open(REF).convert("RGB")
x0, y0, x1, y1 = 355, 1072, 490, 1120
a = ref.crop((x0, y0, x1, y1))
b = app.crop((int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))))
b = b.resize(a.size, Image.LANCZOS)
Z = 5
W, H = a.width * Z, a.height * Z
a = a.resize((W, H), Image.NEAREST); b = b.resize((W, H), Image.NEAREST)
out = Image.new("RGB", (W, H * 2 + 8), (255, 0, 255))
out.paste(a, (0, 0)); out.paste(b, (0, H + 8))
out.save(r"D:\shelem\.psd-new\zoom-grey2.png")
print("wrote zoom-grey2.png", out.size, " ref rect", (x0, y0, x1, y1))

A = np.asarray(app, dtype=np.float32)
lum = A @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
print("\nrow y=1095 of the app, ref x 380..470 (lum / rgb):")
for x in range(380, 471, 3):
    px = A[int(round(my(1095))), int(round(mx(x)))]
    print("  x%3d  lum %5.1f   #%02x%02x%02x" % (x, lum[int(round(my(1095))), int(round(mx(x)))], *[int(v) for v in px]))
