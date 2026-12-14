# -*- coding: utf-8 -*-
"""Clean the owner's ready-made bid buttons out of their panel fragments.

His layer set (web/assets/ui-t/bid-*.png) was cut from the auction panel, so each
piece still carries a slice of the brown plate it stood on:  a blob beside the
minus disc, a band under the pills, a bar at the cartouche's left, a fragment on
the shlem circle.  This script keeps each control's own shape and drops the
plate:  a circle disc is masked by the ellipse through its own bright ink, a pill
by the rounded rect through its own, and the cartouche by the connected shape it
belongs to — with the sample «۱۵۰» diffused out of its interior first, because
that number is live in the app.

Writes bs-*.png next to his files and a proof sheet on a felt sample.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

SRC = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
PROOF = "D:\\shelem\\.psd-new\\bs-proof.png"


def load(name):
    im = Image.open(os.path.join(SRC, name + ".png")).convert("RGBA")
    return im, np.asarray(im).astype(np.float32)


def luma(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def bright_bbox(a, al):
    """bbox of the control's own ink: bright or saturated, never the dull plate"""
    lum = luma(a)
    mx = a[..., :3].max(2)
    mn = a[..., :3].min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    ink = (al > 16) & ((lum > 95) | (sat > 0.40))
    ys, xs = np.nonzero(ink)
    return xs.min(), ys.min(), xs.max(), ys.max()


def ellipse_mask(h, w, box, grow=3):
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    rx, ry = (x1 - x0) / 2.0 + grow, (y1 - y0) / 2.0 + grow
    Y, X = np.mgrid[0:h, 0:w]
    return ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2 <= 1.0


def pill_mask(h, w, box, grow=5):
    x0, y0, x1, y1 = map(int, box)
    x0, y0 = max(0, x0 - grow), max(0, y0 - grow)
    x1, y1 = min(w - 1, x1 + grow), min(h - 1, y1 + grow)
    m = np.zeros((h, w), bool)
    m[y0:y1 + 1, x0:x1 + 1] = True
    r = (y1 - y0 + 1) / 2.0
    Y, X = np.mgrid[0:h, 0:w]
    cx0, cx1 = x0 + r, x1 - r
    cy = (y0 + y1) / 2.0
    inside = (np.abs(Y - cy) <= r + .5)
    col = (X >= cx0) & (X <= cx1)
    capL = ((X - cx0) ** 2 + (Y - cy) ** 2) <= r ** 2
    capR = ((X - cx1) ** 2 + (Y - cy) ** 2) <= r ** 2
    return m & inside & (col | capL | capR)


def comp_at(img, al, seed):
    """the connected opaque shape that owns a seed point"""
    from collections import deque
    op = al > 16
    h, w = op.shape
    seen = np.zeros_like(op)
    sy, sx = seed
    while not op[sy, sx]:                      # walk to the nearest opaque pixel
        sy, sx = sy + 1, sx
    q = deque([(sy, sx)])
    seen[sy, sx] = True
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and op[yy, xx] and not seen[yy, xx]:
                seen[yy, xx] = True
                q.append((yy, xx))
    return seen


def fill_holes(m):
    from collections import deque
    h, w = m.shape
    inv = ~m
    reach = np.zeros_like(m)
    q = deque()
    for y in (0, h - 1):
        for x in range(w):
            if inv[y, x] and not reach[y, x]:
                reach[y, x] = True; q.append((y, x))
    for x in (0, w - 1):
        for y in range(h):
            if inv[y, x] and not reach[y, x]:
                reach[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and inv[yy, xx] and not reach[yy, xx]:
                reach[yy, xx] = True; q.append((yy, xx))
    return m | (inv & ~reach)


def dilate(m, n=1):
    for _ in range(n):
        m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
    return m


def laplace_fill(img, mask):
    """relax the mask's interior until only values its boundary already had remain"""
    ys, xs = np.nonzero(mask)
    y0, y1 = max(0, ys.min() - 3), min(img.shape[0], ys.max() + 4)
    x0, x1 = max(0, xs.min() - 3), min(img.shape[1], xs.max() + 4)
    box = (slice(y0, y1), slice(x0, x1))
    g = mask[box]
    f = img[box][..., :3].astype(np.float64)
    med = np.median(f[~g], 0) if (~g).any() else f[g].mean(0)
    f[g] = med
    for _ in range(4000):
        nb = (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1)) * .25
        f[g] = nb[g]
    tgt = img[box]
    tgt[..., :3] = f.clip(0, 255).astype(np.uint8)
    return img


def clean_circle(name, out):
    im, a = load(name)
    al = a[..., 3]
    h, w = al.shape
    box = bright_bbox(a, al)
    m = ellipse_mask(h, w, box)
    keep = a.copy()
    keep[..., 3] = np.where(m, al, 0)
    Image.fromarray(keep.clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(SRC, out + ".png"))
    print("%-12s %dx%d  ink box=%s  kept %d/%d px" %
          (name, w, h, box, int(m.sum()), h * w))
    return out


def clean_pill(name, out):
    im, a = load(name)
    al = a[..., 3]
    h, w = al.shape
    box = bright_bbox(a, al)
    m = pill_mask(h, w, box)
    keep = a.copy()
    keep[..., 3] = np.where(m, al, 0)
    print("%-12s %dx%d  ink box=%s  pill %d px" % (name, w, h, box, int(m.sum())))
    Image.fromarray(keep.clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(SRC, out + ".png"))
    return out


def clean_cart(name, out):
    im, a = load(name)
    al = a[..., 3]
    h, w = al.shape
    # 1. the sample number: everything in the interior that is not the plate-dark
    med = np.median(a[al > 200][:, :3], 0)
    lum = luma(a)
    x0, y0, x1, y1 = bright_bbox(a, al)
    inner = np.zeros((h, w), bool)
    inner[y0 + 8:y1 - 7, x0 + 8:x1 - 7] = True
    dark = (al > 200) & (lum < 78) & inner
    plate = np.median(a[dark][:, :3], 0) if dark.any() else med
    dist = np.linalg.norm(a[..., :3] - plate, None, 2)
    digit = inner & (al > 16) & (dist > 26)
    digit = fill_holes(digit) & inner
    print("cart plate=%s digits %d px" % (plate.round(0), int(digit.sum())))
    a = laplace_fill(a, dilate(digit, 1))
    # 2. the shape that owns the centre: everything else (his plate bar) goes
    own = comp_at(a, a[..., 3], (h // 2, w // 2))
    own = fill_holes(dilate(own, 1))
    out_arr = a.copy()
    out_arr[..., 3] = np.where(own, a[..., 3], 0)
    Image.fromarray(out_arr.clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(SRC, out + ".png"))
    print("cart shape %d px of %d" % (int(own.sum()), h * w))
    return out


made = []
made.append(clean_circle("bid-book", "bs-book"))
made.append(clean_circle("bid-minus", "bs-minus"))
made.append(clean_circle("bid-plus", "bs-plus"))
made.append(clean_circle("bid-shlem", "bs-shlem"))
made.append(clean_pill("bid-pass", "bs-pass"))
made.append(clean_pill("bid-ok", "bs-ok"))
made.append(clean_cart("bid-cart", "bs-cart"))

# ---------------------------------------------------------------- proof
felt = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-miz\\mz-ground.jpg"
try:
    bg = Image.open(felt).convert("RGB").resize((900, 700))
except Exception:
    bg = Image.new("RGB", (900, 700), (30, 70, 50))
sheet = bg.copy()
d = ImageDraw.Draw(sheet)
x, y, rowh = 14, 20, 0
for n in made:
    c = Image.open(os.path.join(SRC, n + ".png")).convert("RGBA")
    if x + c.width > 886:
        x = 14; y += rowh + 26; rowh = 0
    sheet.paste(c, (x, y), c)
    d.text((x, y + c.height + 2), n, fill=(255, 255, 255))
    x += c.width + 12
    rowh = max(rowh, c.height)
sheet.save(PROOF)
print("\nproof ->", PROOF)
