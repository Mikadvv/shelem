"""Erase the baked *dynamic* values from bid-body.png, from the reference.

The app draws three values live, and the reference screenshot has them burnt in:

  * the quick lens  — «۱۰۰» gold on the flat dark field,
  * the cartouche   — «۱۵۰» gold on the dark plate,
  * the grey line   — «۱۵۰» pale digits to the left of the baked colon.

Two earlier attempts failed visibly and are worth remembering:

  * a masked box blur fills with **black** wherever the mask is wider than the
    blur radius (a 205 px slot, a 13 px radius: the window never reaches a known
    pixel) — the cartouche came out as a black rectangle;
  * a flat rectangle fill over the lens painted over the disc's rim, because the
    fill rectangle's corners fall outside the disc.

So: mask **only the ink** (bright against a flat plate/field/ground), keep every
other pixel of the reference, and reconstruct the masked pixels by diffusing the
real pixels inwards.  Nothing outside a mask can change.
"""
import numpy as np
from PIL import Image

REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
BX0, BY0 = 41, 946

# region -> (ink rect in reference px, luminance floor, dilate)
REGIONS = {
    "quick lens": ((128, 1212, 227, 1258), 42.0, 2),
    "cartouche":  ((444, 1193, 652, 1286), 38.0, 2),
    "grey line":  ((368, 1082, 441, 1109), 90.0, 2),
}


def inpaint(img, mask, window, iters=900):
    """Diffuse known pixels into the mask, inside `window` only."""
    y0, y1, x0, x1 = window
    sub = img[y0:y1, x0:x1].astype(np.float64).copy()
    m = mask[y0:y1, x0:x1].copy()
    known = ~m
    offs = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
    for i in range(iters):
        if known.all():
            break
        acc = np.zeros_like(sub)
        cnt = np.zeros(sub.shape[:2], dtype=np.float64)
        for dy, dx in offs:
            sh = np.roll(np.roll(sub, dy, 0), dx, 1)
            sk = np.roll(np.roll(known, dy, 0), dx, 1)
            acc += sh * sk[..., None]
            cnt += sk
        upd = m & (cnt > 0)
        if not upd.any():
            break
        sub[upd] = acc[upd] / cnt[upd][:, None]
        known |= upd
    img[y0:y1, x0:x1] = sub
    return i, bool(known.all())


def dilate(rect, k):
    x0, y0, x1, y1 = rect
    return max(0, x0 - k), max(0, y0 - k), x1 + k, y1 + k


def boxblur1d(a, r, axis):
    a = np.moveaxis(a, axis, 0)
    p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)], 0)
    c = np.cumsum(p, 0, dtype=np.float64)
    c = np.concatenate([np.zeros((1,) + c.shape[1:]), c], 0)
    n = 2 * r + 1
    return np.moveaxis((c[n:] - c[:-n]) / n, 0, axis)


def boxblur(a, r):
    return boxblur1d(boxblur1d(a, r, 0), r, 1)


def smooth_in_mask(img, mask, r=10, passes=2):
    """Even out the diffused fill: blur the *whole* image (it has no holes now)
    and keep the result inside the mask only, so the mottling the diffusion
    inherited from the boundary cannot outline the old glyphs."""
    for _ in range(passes):
        img[mask] = boxblur(img, r)[mask]
    return img


ref = np.asarray(Image.open(REF).convert("RGB"), dtype=np.float32)
img = ref[BY0:BY0 + 655, BX0:BX0 + 999].copy()
alpha = np.asarray(Image.open(BODY).convert("RGBA"))[:, :, 3]
print("base: reference panel %s | alpha from the published file (min %d)" % (img.shape, alpha.min()))

lum = img @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

for name, (rect, floor, k) in REGIONS.items():
    x0, y0, x1, y1 = rect
    lx0, ly0, lx1, ly1 = x0 - BX0, y0 - BY0, x1 - BX0, y1 - BY0
    w = dilate((lx0, ly0, lx1, ly1), k)
    m = np.zeros(lum.shape, bool)
    m[ly0:ly1, lx0:lx1] = lum[ly0:ly1, lx0:lx1] > floor
    for _ in range(k):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    if name == "quick lens":
        # the slot's corners would reach the disc's inner rim: clip *after*
        # dilating so the fill can never sample the gold ring
        Y, X = np.mgrid[0:655, 0:999]
        m &= np.hypot(X - (178 - BX0), Y - (1229 - BY0)) < 51.0
    keep = np.zeros(lum.shape, bool)
    keep[w[1]:w[3], w[0]:w[2]] = True
    m &= keep
    n = int(m.sum())
    print("\n%-11s ink rect %s floor %.0f -> %d px masked (window %s)" % (name, rect, floor, n, w))
    if n == 0:
        print("  nothing masked; skipped"); continue
    win = (max(0, w[1] - 30), min(655, w[3] + 30), max(0, w[0] - 30), min(999, w[2] + 30))
    it, done = inpaint(img, m, win)
    print("  inpainted %d iterations (converged=%s)" % (it, done))
    smooth_in_mask(img, m, r=10, passes=2)
    inside = m[ly0:ly1, lx0:lx1]
    rem = lum[ly0:ly1, lx0:lx1][inside]
    print("  masked pixels before: lum mean %.1f max %.1f" % (rem.mean(), rem.max()))
    now = (img[ly0:ly1, lx0:lx1] @ np.array([0.299, 0.587, 0.114], dtype=np.float32))[inside]
    print("  after inpaint:       lum mean %.1f max %.1f std %.2f" % (now.mean(), now.max(), now.std()))

Image.fromarray(np.dstack([img.clip(0, 255).astype(np.uint8), alpha]), "RGBA").save(BODY)
print("\nwrote", BODY)

# ---- proof -----------------------------------------------------------------
d = np.abs(ref[BY0:BY0 + 655, BX0:BX0 + 999] - img).max(axis=2)
print("vs reference: max %.0f  px>40 %d" % (d.max(), int((d > 40).sum())))
for name, (x, y) in {"cartouche patch": (470, 1225), "cartouche far": (610, 1220),
                     "lens centre": (178, 1235), "lens corner": (135, 1216),
                     "grey patch": (400, 1090)}.items():
    print("  %-16s ref(%d,%d) rgb %s   now %s" % (name, x, y, ref[y, x].astype(int), img[y - BY0, x - BX0].astype(int)))

# the lens rim must be untouched
LENS = (178, 1229)
yy, xx = np.mgrid[BY0:BY0 + 655, BX0:BX0 + 999]
dist = np.hypot(xx - LENS[0], yy - LENS[1])
ring = (dist > 52) & (dist < 72)
print("\nlens rim ring (%d px): max |ref-now| = %.1f  (0 = untouched)" % (int(ring.sum()), d[ring].max()))

Z = 3
rows = []
for (x0, y0, x1, y1) in (REGIONS["quick lens"][0], REGIONS["cartouche"][0], REGIONS["grey line"][0]):
    a = ref[y0:y1, x0:x1].clip(0, 255).astype(np.uint8)
    b = img[y0 - BY0:y1 - BY0, x0 - BX0:x1 - BX0].clip(0, 255).astype(np.uint8)
    rows.append(np.concatenate([a, np.full((a.shape[0], 4, 3), 255, np.uint8), b], axis=1))
wid = max(r.shape[1] for r in rows) * Z
hei = sum(r.shape[0] for r in rows) * Z + 12 * (len(rows) - 1)
dbg = Image.new("RGB", (wid, hei), (255, 0, 255))
y = 0
for r in rows:
    im = Image.fromarray(r).resize((r.shape[1] * Z, r.shape[0] * Z), Image.NEAREST)
    dbg.paste(im, (0, y)); y += im.height + 12
dbg.save(r"D:\shelem\.psd-new\clear-dyn.png")
print("wrote clear-dyn.png %s (lens, cartouche, grey line; reference | rebuilt)" % (dbg.size,))
