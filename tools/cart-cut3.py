# -*- coding: utf-8 -*-
"""Cut the bid cartouche whole from his reference screen and clear the sample number.

His layer set only carried the plate's middle (the left gold end was cut off and the
«۱۵۰» was baked in).  The reference screen has the complete shape: a flat dark plate
(37,28,29) inside a dull brown-gold ring (~100,63,30) whose wavy outline carries both
cloud ends.  So: mask plate+ring, keep the blob that owns the middle, fill its holes,
then paint the gold digits out with the plate colour (the plate is flat, so a short
relax leaves no trace) and take alpha from the mask, softened by one pixel.

Sheet mapping is calibrated on the two big pills (app fractions 7.65 .. 45.29 % and
54.52 .. 92.36 %), so the cartouche's own fraction can be compared with its slot.
"""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\bs-cart.png"
PROOF = "D:\\shelem\\.psd-new\\bs-cart-ref.png"

a = np.asarray(Image.open(REF).convert("RGB")).astype(np.int32)
H, W = a.shape[:2]
R, G, B = a[..., 0], a[..., 1], a[..., 2]

# ---------------------------------------------------------------- calibration
passband = (R > 180) & (G > 120) & (G < 210) & (B < 130)
passband[:1360] = False
passband[1620:] = False
ys, xs = np.nonzero(passband)
px0, px1 = xs.min(), xs.max()
okband = (G - R > 40) & (G > 140) & (B < 160)
okband[:1360] = False
okband[1620:] = False
ys, xs = np.nonzero(okband)
ox0, ox1 = xs.min(), xs.max()
k = ((92.36 - 7.65) / (ox1 - px0) + (45.29 - 7.65) / (px1 - px0)) / 2
c = 7.65 - k * px0
print("pills: pass %d..%d  ok %d..%d   k=%.6f c=%.4f  (checks pass-right %.2f%%, ok-left %.2f%%)"
      % (px0, px1, ox0, ox1, k, c, k * px1 + c, k * ox0 + c))

# ---------------------------------------------------------------- the shape
plate = np.array([37, 28, 29])
dp = np.linalg.norm(a - plate, None, 2)
ring = (R >= 80) & (R <= 165) & ((G - B) > 22) & ((R - B) > 40)
box = np.zeros((H, W), bool)
box[1100:1380, 330:780] = True
near = box & ((dp < 18) | ring)

from collections import deque
seed = (1248, 400)
seen = np.zeros_like(near)
q = deque([seed])
seen[seed] = True
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < H and 0 <= xx < W and near[yy, xx] and not seen[yy, xx]:
            seen[yy, xx] = True
            q.append((yy, xx))
blob = seen.copy()

inv = ~blob
reach = np.zeros_like(blob)
q = deque()
for yy in range(H):
    for xx in (0, W - 1):
        if inv[yy, xx] and not reach[yy, xx]:
            reach[yy, xx] = True
            q.append((yy, xx))
for xx in range(W):
    for yy in (0, H - 1):
        if inv[yy, xx] and not reach[yy, xx]:
            reach[yy, xx] = True
            q.append((yy, xx))
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        yy, xx = y + dy, x + dx
        if 0 <= yy < H and 0 <= xx < W and inv[yy, xx] and not reach[yy, xx]:
            reach[yy, xx] = True
            q.append((yy, xx))
mask = blob | (inv & ~reach)
ys, xs = np.nonzero(mask)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
print("cartouche x %d..%d y %d..%d  (%d x %d)  blob %d px"
      % (x0, x1, y0, y1, x1 - x0 + 1, y1 - y0 + 1, int(blob.sum())))
print("sheet%%: left %.2f  right %.2f  width %.2f   [app slot 37.63..64.04, w 26.42]"
      % (k * x0 + c, k * (x1 + 1) + c, k * (x1 - x0 + 1)))
print("height %.2f%% of sheet width   [app slot 14.60]" % (k * (y1 - y0 + 1)))

# ---------------------------------------------------------------- digits
er = mask.copy()
for _ in range(11):                     # strip the ring, keep the plate interior
    er = er & np.roll(er, 1, 0) & np.roll(er, -1, 0) & np.roll(er, 1, 1) & np.roll(er, -1, 1)
digits = er & (dp > 8)                  # ink *and* the glyph's own drop shadow
for _ in range(4):                      # swallow the soft edges too
    digits = digits | np.roll(digits, 1, 0) | np.roll(digits, -1, 0) \
        | np.roll(digits, 1, 1) | np.roll(digits, -1, 1)
digits &= er
ys, xs = np.nonzero(digits)
print("digit px %d  bbox x %d..%d y %d..%d" % (int(digits.sum()), xs.min(), xs.max(), ys.min(), ys.max()))

# work only inside the cartouche: the plate is flat, so a short relax leaves no trace
by0, by1 = max(0, ys.min() - 6), min(H, ys.max() + 7)
bx0, bx1 = max(0, xs.min() - 6), min(W, xs.max() + 7)
sub = a.astype(np.float64)[by0:by1, bx0:bx1]
dm = digits[by0:by1, bx0:bx1]
sub[dm] = plate
for _ in range(600):
    nbr = (np.roll(sub, 1, 0) + np.roll(sub, -1, 0) + np.roll(sub, 1, 1) + np.roll(sub, -1, 1)) * .25
    sub[dm] = nbr[dm]
sub = sub.clip(0, 255)
full = a.astype(np.float64)
full[by0:by1, bx0:bx1] = sub
sub = full

# ---------------------------------------------------------------- crop + save
padx = 1
cx0, cy0, cx1, cy1 = max(0, x0 - padx), max(0, y0 - padx), min(W, x1 + padx + 1), min(H, y1 + padx + 1)
sub = sub[cy0:cy1, cx0:cx1]
sm = mask[cy0:cy1, cx0:cx1]
al = np.where(sm, 255.0, 0.0)
for _ in range(2):                      # one pixel of feathering on the silhouette
    al = (al + np.roll(al, 1, 0) + np.roll(al, -1, 0) + np.roll(al, 1, 1) + np.roll(al, -1, 1)) / 5.0
im = Image.fromarray(np.dstack([sub, al.clip(0, 255)]).astype(np.uint8), "RGBA")
im.save(DST)
print("wrote", DST, im.size)

bg = Image.new("RGB", (im.width + 40, im.height + 40), (28, 74, 54))
bg.paste(im, (20, 20), im)
bg.resize((bg.width * 3, bg.height * 3), Image.LANCZOS).save(PROOF)
print("proof ->", PROOF)