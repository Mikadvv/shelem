import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
lum = ref @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

# ---- flood the quick-lens interior from a flat-field pixel ------------------
x0, x1, y0, y1 = 100, 262, 1140, 1336
win = lum[y0:y1, x0:x1]
seed = (1250 - y0, 240 - x0)
assert win[seed] < 72, win[seed]
m = np.zeros(win.shape, bool)
m[seed] = True
for _ in range(4000):
    grown = m | (np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1))
    grown[0], grown[-1], grown[:, 0], grown[:, -1] = False, False, False, False
    grown &= win < 72
    if grown.sum() == m.sum():
        break
    m = grown
ys, xs = np.where(m)
ix0, ix1, iy0, iy1 = (x0 + xs.min(), x0 + xs.max(), y0 + ys.min(), y0 + ys.max())
print("lens interior ref bbox x %d..%d  y %d..%d   (%d x %d, %d px)" % (
    ix0, ix1, iy0, iy1, ix1 - ix0 + 1, iy1 - iy0 + 1, m.sum()))
icx, icy = (ix0 + ix1) / 2, (iy0 + iy1) / 2
print("interior centre (%.1f, %.1f)" % (icx, icy))

# ---- measured glyph ink -----------------------------------------------------
ink = (lum > 110)[1195:1305, 125:233]
yy, xx = np.where(ink)
kx0, kx1, ky0, ky1 = 125 + xx.min(), 125 + xx.max(), 1195 + yy.min(), 1195 + yy.max()
kcx, kcy = (kx0 + kx1) / 2, (ky0 + ky1) / 2
print("ink bbox ref x %d..%d y %d..%d  (%d x %d) centre (%.1f, %.1f)" % (
    kx0, kx1, ky0, ky1, kx1 - kx0 + 1, ky1 - ky0 + 1, kcx, kcy))
print("ink offset from interior centre: dx %+.1f dy %+.1f" % (kcx - icx, kcy - icy))

# ---- design -> CSS helpers --------------------------------------------------
CHIP = 1007.0          # sheet width in ref px (ref x 37..1043)
TOP = 812.0            # dialog top in ref px
ASPECT = 789.0 / CHIP  # sheet height / width
OX, OY = 37.0, 946.0   # body/head asset origin in ref px
W = lambda v: v * 100.0 / CHIP
H = lambda v: v * 100.0 / (CHIP * ASPECT)

def box(refx, refy, refw, refh):
    return "left:%.4f%%;top:%.4f%%;width:%.4f%%;height:%.4f%%" % (
        W(refx - OX), H(refy - TOP), W(refw), H(refh))

print("\n/* ---- generated geometry (sheet width -> %.4f * --W, aspect %.6f) ---- */" % (CHIP / 1080.0, ASPECT))
print("/* sheet: width calc(var(--W)*%.4f) ; height x%.6f */" % (CHIP / 1080.0, ASPECT))
print("/* quick lens interior      */ " + box(ix0, iy0, ix1 - ix0 + 1, iy1 - iy0 + 1))
print("/* quick text box (ink)     */ " + box(kx0, ky0, kx1 - kx0 + 1, ky1 - ky0 + 1))
print("/* quick pad to centre ink  */ pad_right %.4f%% of sheet width = calc(var(--W)*%.4f) ; pad_top calc(var(--W)*%.4f)"
      % ((icx - kcx) * 2 * 100 / CHIP, (icx - kcx) * 2 * CHIP / 1080.0, (kcy - icy) * 2 * CHIP / 1080.0))
print("/* quick font-size (ink %d px tall) */ calc(var(--W)*%.4f)" % (ky1 - ky0 + 1, (ky1 - ky0 + 1) / 0.716 * CHIP / 1080.0))
print("/* quick ink colour */ %s" % ("#%02x%02x%02x" % tuple(int(v) for v in ref[(ky0 + ky1) // 2, (kx0 + kx1) // 2])))
print("/* cartouche ink colour */ %s" % ("#%02x%02x%02x" % tuple(int(v) for v in ref[1240, 500])))

GEO = {
    "head":   (0, 0, 1.0, .1341),
    "body":   (.0040, .1331, .9921, .6504),
    "minus":  (.2532, .3972, .0983, .0904),
    "plus":   (.6822, .3932, .1122, .0983),
    "slam":   (.7954, .3476, .1281, .1579),
    "pass":   (.0765, .5958, .3764, .1182),
    "ok":     (.5452, .5958, .3784, .1182),
    "valtext": (.4042, .3774, .2085, .0953),
    "lastdg": (.3098, .2622, .0507, .0487),
}
print("\n/* ---- from bid-geo.json ---- */")
for k, (x, y, w, h) in GEO.items():
    print("%-8s left:%.2f%%;top:%.3f%%;width:%.2f%%;height:%.3f%%" % (
        k, x * 100, y * 100 / ASPECT, w * 100, h * 100 / ASPECT))

# cartouche value ink, measured from shot 03 runs x 449..648
print("\n/* cartouche ink value: x 449..648 y ~1197..1283, centre %.1f,%.1f */" % ((449 + 648) / 2, 1240))
print("   cart-val " + box(444, 1192, 210, 96))
print("   cart glyph colour  " + "#%02x%02x%02x" % tuple(int(v) for v in ref[1240, 452]))
print("   cart plate colour  " + "#%02x%02x%02x" % tuple(int(v) for v in ref[1215, 600]))
print("   last digit colour  " + "#%02x%02x%02x" % tuple(int(v) for v in ref[1100, 355]))
