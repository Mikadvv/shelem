import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
im = Image.open(SHOT).convert("RGB")
a = np.asarray(im, dtype=np.float32)
print("shot", im.size, "(expect 860x1864 at 430x932 @2x)")

# sheet rect in CSS px from the capture script: [14.55, 308.94, 400.92, 314.13]
SX, SY, SW, SH = 14.55, 308.94, 400.92, 314.13
K = 2.0                                    # device scale factor
box = (int(SX * K) - 6, int(SY * K) - 6, int((SX + SW) * K) + 6, int((SY + SH) * K) + 6)
print("sheet crop device px", box)
shot_sheet = im.crop(box)

# the reference dialog: ref x 37..1043, y 812..1601 (1007 x 789)
ref = Image.open(REF).convert("RGB")
ref_sheet = ref.crop((37, 812, 1044, 1601))
print("ref sheet", ref_sheet.size, "-> shot sheet", shot_sheet.size)

scale = shot_sheet.width / ref_sheet.width
ref_up = ref_sheet.resize(shot_sheet.size, Image.LANCZOS)
pair = Image.new("RGB", (shot_sheet.width, shot_sheet.height * 2 + 10), (255, 0, 255))
pair.paste(ref_up, (0, 0))
pair.paste(shot_sheet, (0, shot_sheet.height + 10))
pair.save(r"D:\shelem\.psd-new\bid-pair.png")
print("wrote bid-pair.png (top = reference, bottom = app)", pair.size)

# gold ink of the cartouche value, in the app's own sheet crop
lum = np.asarray(shot_sheet, dtype=np.float32) @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
# cartouche region: ref frac x (444-37)/1007..(654-37)/1007, y (1192-812)/789..(1288-812)/789
x0 = int((444 - 37) / 1007 * shot_sheet.width); x1 = int((654 - 37) / 1007 * shot_sheet.width)
y0 = int((1192 - 812) / 789 * shot_sheet.height); y1 = int((1288 - 812) / 789 * shot_sheet.height)
sub = lum[y0:y1, x0:x1]
m = sub > 110
ys, xs = np.where(m)
print("\ncartouche ink in the app: x %d..%d (w %d)  y %d..%d (h %d)" % (
    x0 + xs.min(), x0 + xs.max(), xs.max() - xs.min() + 1, y0 + ys.min(), y0 + ys.max(), ys.max() - ys.min() + 1))
print("cartouche box in the crop: x %d..%d  y %d..%d" % (x0, x1, y0, y1))
ink_ref = ref_sheet.crop((444 - 37, 1192 - 812, 654 - 37, 1288 - 812))
ink_ref = ink_ref.resize(ink_ref.size, Image.LANCZOS)
rl = np.asarray(ink_ref, dtype=np.float32) @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
mr = rl > 110
ys2, xs2 = np.where(mr)
print("reference cartouche ink in the same box: x %d..%d (w %d) y %d..%d (h %d)" % (
    xs2.min(), xs2.max(), xs2.max() - xs2.min() + 1, ys2.min(), ys2.max(), ys2.max() - ys2.min() + 1))
print("width ratio app/ref = %.3f   height ratio = %.3f" % (
    (xs.max() - xs.min() + 1) / (xs2.max() - xs2.min() + 1), (ys.max() - ys.min() + 1) / (ys2.max() - ys2.min() + 1)))

# quick plate ink, same treatment
qx0 = int((112 - 37) / 1007 * shot_sheet.width); qx1 = int((244 - 37) / 1007 * shot_sheet.width)
qy0 = int((1163 - 812) / 789 * shot_sheet.height); qy1 = int((1295 - 812) / 789 * shot_sheet.height)
qm = lum[qy0:qy1, qx0:qx1] > 110
ys3, xs3 = np.where(qm)
print("\nquick ink in the app: x %d..%d (w %d) y %d..%d (h %d)" % (
    qx0 + xs3.min(), qx0 + xs3.max(), xs3.max() - xs3.min() + 1, qy0 + ys3.min(), qy0 + ys3.max(), ys3.max() - ys3.min() + 1))
qr = np.asarray(shot_sheet.crop((qx0, qy0, qx1, qy1)).resize((qx1 - qx0, qy1 - qy0)), dtype=np.float32)
qr = ref_sheet.crop((112 - 37, 1163 - 812, 244 - 37, 1295 - 812))
qr_l = np.asarray(qr, dtype=np.float32) @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
qrm = qr_l > 110
ys4, xs4 = np.where(qrm)
print("reference quick ink: x %d..%d (w %d) y %d..%d (h %d)" % (
    xs4.min(), xs4.max(), xs4.max() - xs4.min() + 1, ys4.min(), ys4.max(), ys4.max() - ys4.min() + 1))

# what is on top at the sheet's middle?  (informational: colours at a few points)
print("\ncentre pixel of the crop #%02x%02x%02x" % tuple(int(v) for v in np.asarray(shot_sheet)[shot_sheet.height // 2, shot_sheet.width // 2]))
