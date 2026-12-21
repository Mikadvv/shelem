# -*- coding: utf-8 -*-
"""Inspect the finished bid-body.png: locate the grey line, verify the two
cleared regions, and render a phone-size mock with HTML-style overlay text."""
import numpy as np
from PIL import Image

DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946          # body crop origin (ref coords)
body = np.asarray(Image.open(DST + "bid-body.png").convert("RGB")).astype(np.float32)
lum = body.mean(axis=2)
bh, bw, _ = body.shape
print("body", bw, bh)

# grey line: bright grey pixels on the olive field, below the paragraph,
# above the plate top (plate starts local y=230).
gl = lum > 92
sub = np.zeros((bh, bw), bool)
sub[100:230, :] = gl[100:230, :]
rowsum = sub.sum(axis=1)
ys = np.where(rowsum > 4)[0]
print("grey-line rows local y:", ys.min(), "..", ys.max())
xs = np.where(sub[ys.min():ys.max() + 1].sum(axis=0) > 1)[0]
print("grey-line cols local x:", xs.min(), "..", xs.max())
print("row sums:", [(int(y), int(rowsum[y])) for y in ys])

# where does the grey ink start (after the cleared zone)?
r = sub[ys.min():ys.max() + 1]
colsum = r.sum(axis=0)
first = np.where(colsum > 0)[0]
print("first ink col:", int(first.min()))
# gap map: print runs of empty columns between x=300..500
empty = [int(x) for x in range(300, 520) if colsum[x] == 0]
print("empty cols 300..520:", empty[:5], "...", empty[-5:] if empty else None) 

# vertical extent of the grey text (fully lit rows of ink)
sub2 = sub[:, 380:700]
rs2 = sub2.sum(axis=1)
yy = np.where(rs2 > 2)[0]
print("text rows (x>380):", yy.min(), "..", yy.max(), "height", yy.max() - yy.min() + 1)

dx0, dx1 = 321, 437
dy0, dy1 = 128, 178
crop = body[dy0 - 24:dy1 + 24, max(0, dx0 - 24):dx1 + 40]
Image.fromarray(crop.astype(np.uint8)).resize(((crop.shape[1]) * 4, (crop.shape[0]) * 4), Image.NEAREST) \
    .save(OUT + "zoom-last.png")
print("wrote zoom-last.png")

# cartouche value box
vx0, vx1, vy0, vy1 = 403, 612, 246, 341
crop = body[vy0 - 16:vy1 + 16, vx0 - 16:vx1 + 16]
Image.fromarray(crop.astype(np.uint8)).resize(((crop.shape[1]) * 3, (crop.shape[0]) * 3), Image.NEAREST) \
    .save(OUT + "zoom-val.png")
print("wrote zoom-val.png")

# ---- phone mock: body drawn at its natural ref scale on a dark backdrop,
#      with overlay text drawn by PIL at the sizes the CSS will use.
mock = Image.new("RGB", (1080, 1000), (12, 12, 12))
mock.paste(Image.open(DST + "bid-head.png").convert("RGB"), (37, 20))
mock.paste(Image.open(DST + "bid-body.png").convert("RGB"), (BX0, 20 + 135))
w = 1080
mock.save(OUT + "mock-plain.png")
print("wrote mock-plain.png")
