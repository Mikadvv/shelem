# -*- coding: utf-8 -*-
"""Bid-sheet art layers v4.

Removal technique is chosen per element:
  * bilaterally symmetric plates/cartouche -> horizontal mirror fill (the shape is
    symmetric about its own centre, so the surrounding material is exact)
  * woven panel behind live text        -> row-wise run fill from the nearest
    non-text pixels (the weave is near-static along a row)
A masked median pass smooths the seams afterwards.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
L, T, SW = 37, 812, 1007
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)

def R(x0, x1, y0, y1):
    return src[y0:y1 + 1, x0:x1 + 1].copy()

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

def mirror_fill(block, mask, iters=2, radius=2):
    """Fill mask from the mirrored position across the block's vertical axis."""
    h, w, _ = block.shape
    out = block.copy()
    yy, xx = np.mgrid[0:h, 0:w]
    mx = (w - 1) - xx
    out[mask] = out[yy[mask], mx[mask]]
    # smooth the seam: replace masked pixels with the masked median around them
    for _ in range(iters):
        acc = np.zeros_like(out)
        cnt = np.zeros((h, w, 1), np.float32)
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                sh = np.roll(np.roll(out, dy, 0), dx, 1)
                acc += sh
                cnt += 1.0
        out = np.where(mask[..., None], acc / cnt, out)
    return out

def run_fill(block, mask, ctx=26):
    h, w, _ = block.shape
    out = block.copy()
    for y in range(h):
        row = mask[y]
        if not row.any():
            continue
        xs = np.where(row)[0]
        i = 0
        while i < len(xs):
            a = xs[i]
            b = a
            while i + 1 < len(xs) and xs[i + 1] <= b + 1:
                i += 1
                b = xs[i]
            i += 1
            left = out[y, max(0, a - ctx):a]
            right = out[y, b + 1:min(w, b + 1 + ctx)]
            parts = [p for p in (left, right) if len(p)]
            if parts:
                out[y, a:b + 1] = np.mean([np.median(p, axis=0) for p in parts], axis=0)
    return out

def circle_alpha(w, h, feather=1.5):
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    d = np.sqrt(((xx - cx) / (w / 2.0)) ** 2 + ((yy - cy) / (h / 2.0)) ** 2)
    return (np.clip((1.0 - d) * (min(w, h) / (2.0 * feather)) + 0.5, 0, 1) * 255).astype(np.uint8)

def save_rgba(rgb, alpha, name):
    a = np.clip(rgb, 0, 255).astype(np.uint8)
    Image.fromarray(np.dstack([a, alpha]), "RGBA").save(os.path.join(DST, name))

os.makedirs(DST, exist_ok=True)

# ---------------------------------------------------------------- header
head = R(37, 1043, 812, 946)
mimg = Image.new("L", (head.shape[1], head.shape[0]), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, head.shape[1] - 1, 74], radius=30, fill=255)
md.rectangle([0, 40, head.shape[1] - 1, head.shape[0] - 1], fill=255)
save_rgba(head, np.array(mimg), "bid-head.png")

# ---------------------------------------------------------------- body panel
body = R(41, 1039, 946, 1600)
bh, bw = body.shape[:2]
bm = np.zeros((bh, bw), bool)
for (ya, yb) in ((948, 1034), (1072, 1138)):
    bm[ya - 946:yb - 946, :] = body[ya - 946:yb - 946, :].mean(axis=2) > 96
bm = dilate(bm, 3)
body_clean = run_fill(body, bm, ctx=30)
print("body text mask px=%d" % bm.sum())
mimg = Image.new("L", (bw, bh), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, bw - 1, bh - 1], radius=30, fill=255)
save_rgba(body_clean, np.array(mimg), "bid-body.png")

# ---------------------------------------------------------------- left plate ۱۰۰
book = R(114, 270, 1162, 1320)
bmask = np.zeros(book.shape[:2], bool)
strip = book[1210 - 1162:1276 - 1162, 120 - 114:266 - 114]
bmask[1210 - 1162:1276 - 1162, 120 - 114:266 - 114] = strip.mean(axis=2) > 100
bmask = dilate(bmask, 2)
book_clean = mirror_fill(book, bmask, iters=3, radius=2)
print("book glyph mask px=%d" % bmask.sum())
save_rgba(book_clean, circle_alpha(book.shape[1], book.shape[0]), "bid-book.png")

# ---------------------------------------------------------------- amber minus
minus = R(292, 390, 1212, 1302)
save_rgba(minus, circle_alpha(minus.shape[1], minus.shape[0]), "bid-minus.png")

# ---------------------------------------------------------------- cartouche
cart = R(447, 712, 1176, 1322)
cm = np.zeros(cart.shape[:2], bool)
sub = cart[1198 - 1176:1298 - 1176, 478 - 447:706 - 447]
cm[1198 - 1176:1298 - 1176, 478 - 447:706 - 447] = sub.mean(axis=2) > 105
cm = dilate(cm, 2)
cart_clean = mirror_fill(cart, cm, iters=3, radius=2)
print("cart glyph mask px=%d" % cm.sum())
save_rgba(cart_clean, np.full(cart.shape[:2], 255, np.uint8), "bid-cart.png")

# ---------------------------------------------------------------- green plus
plus = R(724, 836, 1208, 1306)
save_rgba(plus, circle_alpha(plus.shape[1], plus.shape[0]), "bid-plus.png")

# ---------------------------------------------------------------- right plate شلم
sh = R(838, 966, 1162, 1320)
sm = np.zeros(sh.shape[:2], bool)
sub = sh[1214 - 1162:1270 - 1162, 850 - 838:958 - 838]
sm[1214 - 1162:1270 - 1162, 850 - 838:958 - 838] = sub.mean(axis=2) > 100
sm = dilate(sm, 2)
sh_clean = mirror_fill(sh, sm, iters=3, radius=2)
print("shlem glyph mask px=%d" % sm.sum())
save_rgba(sh_clean, circle_alpha(sh.shape[1], sh.shape[0]), "bid-shlem.png")

# ---------------------------------------------------------------- buttons
save_rgba(R(114, 492, 1412, 1530), np.full((119, 379), 255, np.uint8), "bid-pass.png")
save_rgba(R(586, 966, 1412, 1530), np.full((119, 381), 255, np.uint8), "bid-ok.png")
print("done")