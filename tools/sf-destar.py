"""Remove the star badge from the seat frame artwork without redrawing it.

He asked for the little star inside the name capsule to go.  It is baked into
his own frame art (frame.png, cut to 415x471 per metal) and it sits on three
things at once: the capsule's left cap, the gold rail running behind it, and the
felt above the rail.  Nothing in CSS can switch a baked pixel off, so the star's
rectangle is replaced by the pixels it hides, all of them his own:

  · the flood filled star silhouette measures what has to go (the rectangle is
    asserted to cover it), so the patch cannot leave a fragment of his star
    behind;
  · the capsule's left cap is the mirrored right cap: the mirror column is
    measured by scoring every candidate column on how well the plate field
    mirrors onto itself;
  · the rail is a horizontal band, so its cross-section is rebuilt row by row
    from the same rail on the right of the capsule — every row keeps his
    colours, his antialiasing and his transparency;
  · the felt above the rail is transparent on both sides and stays transparent;
  · every edge of the patch is feathered into the untouched art.

Writes  sf-<metal>-clean.png  next to the originals; the shipped art stays put.
"""
from collections import deque

import numpy as np
from PIL import Image

ASSETS = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
OUT = r"D:\shelem\.psd-new"

RECT = {"silver": (84, 386, 202, 471), "gold": (78, 384, 196, 471)}   # x0,y0,x1,y1
SEED = {"silver": (133, 430), "gold": (120, 430)}
BRIGHT = {"silver": (150, 60), "gold": (150, 60)}     # lum min, sat bound
RAIL_COLS = {"silver": (330, 346), "gold": (338, 354)}
AXIS = (200.0, 250.0)
FEATHER = 16


def load(metal, name=None):
    f = name or f"{metal}.png"
    return np.asarray(Image.open(f"{ASSETS}\\sf-{f}").convert("RGBA")).astype(np.float64)


def masks(a):
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    big = np.maximum(np.maximum(r, g), b)
    sat = big - np.minimum(np.minimum(r, g), b)
    plate = (al > 60) & (b > r + 6) & (lum < 125) & (sat < 70)
    return lum, sat, plate


def star_core(a, metal):
    """his star, flood filled from a point inside it"""
    lum, sat, _ = masks(a)
    x0, y0, x1, y1 = RECT[metal]
    cut, satbound = BRIGHT[metal]
    m = np.zeros(lum.shape, bool)
    m[y0:y1, x0:x1] = True
    m &= (a[..., 3] > 60) & (lum > cut)
    m &= (sat < satbound) if metal == "silver" else (sat > satbound)
    sx, sy = SEED[metal]
    while sy < a.shape[0] - 1 and not m[sy, sx]:
        sy += 1
    seen = np.zeros_like(m)
    seen[sy, sx] = True
    q = deque([(sx, sy)])
    H, W = m.shape
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and m[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((nx, ny))
    return seen


def best_axis(a, plate):
    m = plate[405:455, :]
    cols = np.arange(160, 310)
    best, score = None, -1
    for axis in np.arange(AXIS[0], AXIS[1], 0.5):
        src = np.round(2 * axis - cols).astype(int)
        ok = (src >= 0) & (src < a.shape[1])
        left, right = m[:, cols[ok]], m[:, src[ok]]
        s = (left & right).sum() / max((left | right).sum(), 1)
        if s > score:
            best, score = axis, s
    return best, score


def repair(metal):
    a = load(metal)
    _, _, plate = masks(a)
    axis, score = best_axis(a, plate)
    full = plate[405:455, :].sum(axis=0) > 25              # columns the capsule fills
    cap_right = int(np.nonzero(full)[0].max()) + 10        # + the rim outside them
    cap_left = int(round(2 * axis - cap_right))

    core = star_core(a, metal)
    ys, xs = np.nonzero(core)
    x0, y0, x1, y1 = RECT[metal]
    inside = (xs.min() >= x0) and (xs.max() < x1) and (ys.min() >= y0) and (ys.max() < y1)
    print(f"{metal}: star n={core.sum()} x {xs.min()}..{xs.max()} y {ys.min()}..{ys.max()}"
          f" | capsule {cap_left}..{cap_right} axis={axis:.1f} (IoU {score:.3f})"
          f" | rect={RECT[metal]} covers star: {inside}")
    assert inside, "the patch rectangle must cover the whole star"

    cols = np.arange(a.shape[1])
    src_x = np.clip(np.round(2 * axis - cols).astype(int), 0, a.shape[1] - 1)
    mirror = a[:, src_x]                                   # his capsule, mirrored
    rc = RAIL_COLS[metal]
    rail = a[:, rc[0]:rc[1]].mean(axis=1)                  # his rail cross-section

    # the patch: the rail profile left of the capsule, the mirrored capsule right
    # of it — the two meet on the cap's vertical tangent, where the rim is
    # vertical, so the join follows his own silhouette.
    patch = mirror[y0:y1, x0:x1].copy()
    left_zone = np.arange(x0, x1) < cap_left
    patch[:, left_zone] = rail[y0:y1, None, :]

    out = a.copy()
    out[y0:y1, x0:x1] = patch
    # feather: the right edge lands inside the capsule field (both sides are his
    # flat field, so a ramp is watertight), the left edge on the rail profile,
    # which is the same cross-section it replaces.
    w = x1 - x0
    ramp = np.ones(w)
    ramp[w - FEATHER:] = np.linspace(1, 0, FEATHER)
    ramp[:4] = np.linspace(0, 1, 4)
    alpha = np.repeat(np.repeat(ramp[None, :, None], y1 - y0, axis=0), 4, axis=2)
    out[y0:y1, x0:x1] = patch * alpha + a[y0:y1, x0:x1] * (1 - alpha)

    dst = f"{ASSETS}\\sf-{metal}-clean.png"
    Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst)

    for tag, box, size in (("zoom", (60, 375, 340, 471), (280 * 5, 96 * 5)),
                           ("render", (0, 0, 415, 471), (93 * 6, 105 * 6))):
        for f, suffix in ((f"{metal}.png", "was"), (f"{metal}-clean.png", "now")):
            bg = Image.new("RGBA", (a.shape[1], a.shape[0]), (255, 0, 255, 255))
            bg.alpha_composite(Image.open(f"{ASSETS}\\sf-{f}").convert("RGBA"))
            bg.convert("RGB").crop(box).resize(
                size, Image.NEAREST if tag == "zoom" else Image.LANCZOS).save(
                f"{OUT}\\z-sf-{metal}-{tag}-{suffix}.png")


for metal in ("silver", "gold"):
    repair(metal)