"""Final geometry for the bid sheet's live text, measured in reference pixels."""
import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
im = Image.open(REF).convert("RGB")
ref = np.asarray(im, dtype=np.float32)
lum = ref @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

# ---- the quick lens: find the ring along the centre row and column ----------
def runs(vals, coords, thr=120):
    out, start = [], None
    for i, v in enumerate(vals):
        if v > thr and start is None:
            start = i
        elif v <= thr and start is not None:
            out.append((coords[start], coords[i - 1])); start = None
    if start is not None:
        out.append((coords[start], coords[-1]))
    return out

row_y, col_x = 1229, 178
print("ring runs on row y=%d, x 95..265:" % row_y)
for a, b in runs(lum[row_y, 95:266], list(range(95, 266))):
    if b - a >= 2:
        print("   gold x %d..%d (width %d)" % (a, b, b - a + 1))
print("ring runs on col x=%d, y 1150..1320:" % col_x)
for a, b in runs(lum[1150:1321, col_x], list(range(1150, 1321))):
    if b - a >= 2:
        print("   gold y %d..%d (width %d)" % (a, b, b - a + 1))

# ---- the glyph ink inside the disc, rim excluded ---------------------------
cy, cx = 1229, 178
yy, xx = np.mgrid[1190:1310, 110:250]
dist = np.hypot(xx - cx, yy - cy)
win = lum[1190:1310, 110:250]
ink = (dist < 52) & (win > 110)
ys, xs = np.where(ink)
kx0, kx1, ky0, ky1 = 110 + xs.min(), 110 + xs.max(), 1190 + ys.min(), 1190 + ys.max()
kcx, kcy = (kx0 + kx1) / 2, (ky0 + ky1) / 2
print("\nink bbox ref x %d..%d (%d wide) y %d..%d (%d tall) centre (%.1f, %.1f) px %d"
      % (kx0, kx1, kx1 - kx0 + 1, ky0, ky1, ky1 - ky0 + 1, kcx, kcy, ink.sum()))
print("ink offset from a box centred at (%d,%d): dx %+.1f dy %+.1f" % (cx, cy, kcx - cx, kcy - cy))
print("ink colour at stroke: #%02x%02x%02x" % tuple(int(v) for v in ref[1247, 137]))

# ---- the disc: dark interior bounded by the ring ---------------------------
inner = (dist < 70) & (win < 72)
ys, xs = np.where(inner)
print("interior bbox ref x %d..%d y %d..%d" % (110 + xs.min(), 110 + xs.max(), 1190 + ys.min(), 1190 + ys.max()))

# ---- grey line: the baked digits, and the colon ----------------------------
print("\ngrey line, row y=1095, x 360..470 lum:")
print(" ".join("%d:%.0f" % (x, lum[1095, x]) for x in range(360, 471, 5)))
g = (lum > 100)[1070:1120, 360:470]
ys, xs = np.where(g)
print("grey ink bbox ref x %d..%d y %d..%d" % (360 + xs.min(), 360 + xs.max(), 1070 + ys.min(), 1070 + ys.max()))
print("label ink colour #%02x%02x%02x   bg #%02x%02x%02x"
      % (*[int(v) for v in ref[1095, 400]], *[int(v) for v in ref[1075, 400]]))

# ---- CSS ------------------------------------------------------------------
CHIP, TOP, ASPECT, OX = 1007.0, 812.0, 789.0 / 1007.0, 37.0
P = lambda v: v * 100.0 / CHIP
Q = lambda v: (v - TOP) / CHIP * 100.0 / ASPECT
S = lambda v: v / CHIP * 100.0 / ASPECT
PX = 0.9324 / CHIP      # one reference px as a fraction of --W
print("\n/* --- ready to paste: 1 ref px = calc(var(--W)*%.6f) --- */" % PX)

def line(name, x, y, w, h, extra=""):
    print("%-10s left:%.4f%%;top:%.4f%%;width:%.4f%%;height:%.4f%%%s" % (name, P(x - OX), Q(y), P(w), S(h), extra))

hit = 66   # half-side of the quick hit box, ref px
line("#bsQuick", cx - hit, cy - hit, 2 * hit, 2 * hit)
print("#bsQuick  pad to put the ink centre at the box centre: padding-top %.4f%% ; (dx %+.1f dy %+.1f ref px)"
      % (2 * (kcy - cy) / CHIP * 100, kcx - cx, kcy - cy))
print("#bsQuick  font-size: ink %d px tall -> calc(var(--W)*%.4f)" % (ky1 - ky0 + 1, (ky1 - ky0 + 1) / 0.716 * PX))
line("#bsVal", 444, 1192, 210, 96)
print("#bsVal    font-size: ink 86 px tall -> calc(var(--W)*%.4f)" % (86 / 0.716 * PX))
# grey digits: right edge just left of the colon, centre y 1095
print("#bsLast   right:%.4f%%;top:%.4f%%;width:%.4f%%;height:%.4f%%"
      % (100 - P(436 - OX), Q(1075), P(90), S(40)))
print("#bsLast   font-size: ink 24 px tall -> calc(var(--W)*%.4f)" % (24 / 0.716 * PX))
