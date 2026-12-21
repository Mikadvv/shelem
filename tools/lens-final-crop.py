import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946

ref = Image.open(REF).convert("RGB")
body = Image.open(BODY).convert("RGB")

# lens neighbourhood: ref x 100..250, y 1170..1300  ->  frame x 59..209, y 224..354
box = (100, 1170, 250, 1300)
r = ref.crop(box)
b = body.crop((box[0] - BX0, box[1] - BY0, box[2] - BX0, box[3] - BY0))

Z = 4
r = r.resize((r.width * Z, r.height * Z), Image.NEAREST)
b = b.resize((b.width * Z, b.height * Z), Image.NEAREST)
gap = 12
out = Image.new("RGB", (r.width * 2 + gap, r.height), (255, 0, 255))
out.paste(r, (0, 0))
out.paste(b, (r.width + gap, 0))
out.save(r"D:\shelem\.psd-new\cmp-lens-final.png")

a = np.asarray(body, dtype=np.int16)
# frame band of the erased glyph
band = a[264:341, 85:192]
lum = band @ np.array([0.299, 0.587, 0.114])
print("clean crop written; cmp-lens-final.png")
print("erased band: lum min %.1f max %.1f mean %.2f std %.2f" % (lum.min(), lum.max(), lum.mean(), lum.std()))
print("bright(>60) px in band:", int((lum > 60).sum()), " (>44):", int((lum > 44).sum()))
