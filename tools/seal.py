"""Two cuts out of the sheet's one seal layer (`pf-check.png`, a gold cog whose disc
carries a check).

The mock uses that same shape twice, and neither use is a check:

  * over the ring, gold, with the level number on its dark disc -- so the glyph has
    to come off, and the disc's own shading is rebuilt from the pixels that are left;
  * beside the name, blue, with the check kept -- so the warm ramp is remapped onto
    a blue one, darkest on the disc, white on the check.

    python tools/seal.py
"""
import numpy as np
from PIL import Image

DIR = r"D:\shelem\backend\cmd\play\web\assets\ui-p"
SRC = DIR + r"\pf-check.png"
OUT_SEAL = DIR + r"\pf-lvseal.png"        # gold, glyph off, for the level badge
OUT_BLUE = DIR + r"\pf-verified.png"      # blue, check kept, for the name

im = Image.open(SRC).convert("RGBA")
a = np.asarray(im).astype(np.float32)
h, w = a.shape[:2]
rgb = a[:, :, :3]
alpha = a[:, :, 3]
lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

print("seal", (w, h), "alpha>8", int((alpha > 8).sum()), "lum range",
      round(float(lum[alpha > 8].min()), 1), "-", round(float(lum[alpha > 8].max()), 1))

# ---- the glyph: the bright strokes that are NOT part of the rim ----------------
# Flood the bright pixels inwards from the border; what the flood cannot reach is
# the check, because the disc it sits in is dark.
bright = (lum > 150) & (alpha > 8)
reach = np.zeros_like(bright)
reach[0, :] |= bright[0, :]
reach[-1, :] |= bright[-1, :]
reach[:, 0] |= bright[:, 0]
reach[:, -1] |= bright[:, -1]
for _ in range(400):
    grown = reach.copy()
    grown[1:, :] |= reach[:-1, :]
    grown[:-1, :] |= reach[1:, :]
    grown[:, 1:] |= reach[:, :-1]
    grown[:, :-1] |= reach[:, 1:]
    grown &= bright
    if np.array_equal(grown, reach):
        break
    reach = grown
glyph = bright & ~reach
# grow the glyph so its anti-aliased fringe goes with it
for _ in range(2):
    g = glyph.copy()
    g[1:, :] |= glyph[:-1, :]
    g[:-1, :] |= glyph[1:, :]
    g[:, 1:] |= glyph[:, :-1]
    g[:, :-1] |= glyph[:, 1:]
    glyph = g
print("check pixels", int(glyph.sum()))

# ---- rebuild the disc under the glyph ----------------------------------------
# Solving Laplace inside the hole still leaves the glyph's silhouette as a ghost (the
# surrounding disc is a gradient, and a smooth fill across a thin stroke bends it).
# The disc is instead re-rendered from its own shading: a radial profile read off the
# pixels the glyph did not touch, plus a plane for the light's tilt, so the plate is
# uniform and nothing of the check survives.
cy, cx = (h - 1) / 2.0, (w - 1) / 2.0
yy, xx = np.mgrid[0:h, 0:w]
rad = np.hypot(xx - cx, yy - cy)
rmax = min(w, h) * 0.375          # the brown disc only: the gold rim is left alone
inner = rad < rmax
hole = glyph & inner
print("glyph reach outside the disc:", int((glyph & ~inner).sum()))
sample = (alpha > 8) & inner & ~glyph & (rad < rmax - 1.0)

# radial profile, in 24 rings, from the pixels that are still the disc
bins = np.clip((rad / rmax * 24).astype(int), 0, 23)
prof = np.zeros((24, 3), np.float32)
have = np.zeros(24, bool)
for b in range(24):
    sel = sample & (bins == b)
    if sel.any():
        prof[b] = np.median(rgb[sel], axis=0)
        have[b] = True
# any ring the glyph swallowed whole takes the nearest ring that is still there
for b in range(24):
    if have[b]:
        continue
    for d in range(1, 24):
        if b - d >= 0 and have[b - d]:
            prof[b] = prof[b - d]
            break
        if b + d < 24 and have[b + d]:
            prof[b] = prof[b + d]
            break
    have[b] = True
# the plane: fit rgb - prof(rad) over the disc
resid = rgb - prof[bins]
A = np.stack([np.ones_like(xx, np.float32), xx - cx, yy - cy], axis=-1)
flat = resid[sample]
M = np.stack([np.ones(len(flat), np.float32), (xx - cx)[sample], (yy - cy)[sample]], axis=-1)
coef, *_ = np.linalg.lstsq(M, flat, rcond=None)
tilt = A @ coef
seal = rgb.copy()
rebuilt = np.clip(prof[bins] + tilt, 0, 255)
seal[inner] = rebuilt[inner]
print("mended", int(hole.sum()), "profile r0/r23", prof[0].round(1), prof[23].round(1))

Image.fromarray(np.dstack([seal, alpha]).astype(np.uint8), "RGBA").save(OUT_SEAL)
print("wrote", OUT_SEAL)

# ---- the blue one: remap the warm ramp, keep the check ------------------------
lo, hi = 58.0, 236.0
t = np.clip((lum - lo) / (hi - lo), 0.0, 1.0)[:, :, None]
ramp = np.array([[0x18, 0x3d, 0x74],   # the disc's shadow
                 [0x2f, 0x6d, 0xb8],
                 [0x5f, 0xa2, 0xe8],   # the rim
                 [0xff, 0xff, 0xff]],  # the check
                dtype=np.float32)
pos = t[:, :, 0] * (len(ramp) - 1)
i0 = np.clip(np.floor(pos).astype(int), 0, len(ramp) - 2)
frac = (pos - i0)[:, :, None]
blue = ramp[i0] * (1 - frac) + ramp[i0 + 1] * frac
Image.fromarray(np.dstack([blue, alpha]).astype(np.uint8), "RGBA").save(OUT_BLUE)
print("wrote", OUT_BLUE)
