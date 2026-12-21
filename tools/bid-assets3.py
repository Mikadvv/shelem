# -*- coding: utf-8 -*-
"""Bid-sheet art layers v3 — strip-limited radial fill.

Each control is cut from the reference screenshot at native design resolution.
Only the baked dynamic glyphs are removed: the strip that holds them is filled
per row with the nearest *dark* background pixels just outside the glyph runs,
so rings, bevels and the surrounding weave are left untouched.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
L, T, SW = 37, 812, 1007
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)

def R(x0, x1, y0, y1):
    return src[y0:y1 + 1, x0:x1 + 1]

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

def dark(block, thresh=95):
    """pixels that already look like the panel/plate interior"""
    v = block.mean(axis=2)
    return v < thresh

def strip_fill(block, box, glyph_thresh=120, pad=3, band=None):
    """box=(x0,x1,y0,y1) around the baked glyphs.  Inside the box, bright pixels
    (and anything within `pad` of them) are replaced, row by row, with the mean
    of the nearest dark pixel runs to their left and right.  Outside the box the
    block is returned unchanged, so rings and edges survive intact."""
    x0, x1, y0, y1 = box
    out = block.copy()
    sub = block[y0:y1 + 1, x0:x1 + 1]
    m = sub.max(axis=2) > glyph_thresh
    if band:
        bb0, bb1 = band
        mm = np.zeros_like(m)
        mm[bb0 - y0:bb1 - y0 + 1] = m[bb0 - y0:bb1 - y0 + 1]
        m = mm
    m = dilate(m, pad)
    m &= ~dark(sub, 92)
    h, w, _ = sub.shape
    for y in range(h):
        row = m[y]
        if not row.any():
            continue
        xs = np.where(row)[0]
        s = xs[0]
        e = xs[-1]
        # split into runs and fill each between its nearest dark neighbours
        i = 0
        while i < len(xs):
            a = xs[i]
            b = a
            while i + 1 < len(xs) and xs[i + 1] <= b + pad * 2 + 1:
                i += 1
                b = xs[i]
            i += 1
            left = sub[y, max(0, a - 30):a]
            right = sub[y, b + 1:min(w, b + 31)]
            parts = []
            for side in (left, right):
                if len(side):
                    d = side[side.mean(axis=1) < 92]
                    if len(d):
                        parts.append(np.median(d, axis=0))
                    else:
                        parts.append(np.median(side, axis=0))
            if parts:
                sub[y, a:b + 1] = np.mean(parts, axis=0)
    out[y0:y1 + 1, x0:x1 + 1] = sub
    return out

def strip_fill_vertical(block, box):
    """For text sitting directly on a woven panel: replace the box contents with
    values interpolated vertically from just above and below the box, so the
    weave pattern continues and no glyph residue shows through."""
    x0, x1, y0, y1 = box
    out = block.copy()
    up = block[max(0, y0 - 5):y0, x0:x1 + 1]
    dn = block[y1 + 1:y1 + 6, x0:x1 + 1]
    parts = [p for p in (up, dn) if len(p)]
    if not parts:
        return out
    med = np.mean([np.median(p, axis=0) for p in parts], axis=0)
    xr = np.arange(x1 - x0 + 1, dtype=np.float32)
    span = max(1, y1 - y0)
    for k, y in enumerate(range(y0, y1 + 1)):
        t = k / span
        # blend the vertical neighbours with a touch of horizontal noise so the
        # area does not read as a flat rectangle
        row = med * (1.0 - 0.08 * np.sin(2.4 * xr / 17.0 + 3.1 * t))[:, None]
        out[y, x0:x1 + 1] = row
    return out

def circle_alpha(w, h, feather=1.0):
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    rx, ry = w / 2.0, h / 2.0
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    return (np.clip((1.0 - d) * (w / (2.0 * feather)) + 0.5, 0, 1) * 255).astype(np.uint8)

def save_rgba(rgb, alpha, name):
    a = np.clip(rgb, 0, 255).astype(np.uint8)
    Image.fromarray(np.dstack([a, alpha]), "RGBA").save(os.path.join(DST, name))

os.makedirs(DST, exist_ok=True)

# ---------------- header band (static label kept; top corners rounded) -------
head = R(37, 1043, 812, 946)
mimg = Image.new("L", (head.shape[1], head.shape[0]), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, head.shape[1] - 1, 74], radius=30, fill=255)
md.rectangle([0, 40, head.shape[1] - 1, head.shape[0] - 1], fill=255)
save_rgba(head, np.array(mimg), "bid-head.png")

# ---------------- body panel (both live text lines cleared) -----------------
body = R(41, 1039, 946, 1600)
body_clean = body.copy()
# paragraph (two white lines) and the grey «آخرین امتیاز…» line
body_clean = strip_fill(body_clean, (48 - 41, 1000 - 41, 948 - 946, 1032 - 946),
                        glyph_thresh=120, pad=5)
body_clean = strip_fill(body_clean, (620 - 41, 1000 - 41, 1074 - 946, 1136 - 946),
                        glyph_thresh=120, pad=5)
mimg = Image.new("L", (body.shape[1], body.shape[0]), 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, body.shape[1] - 1, body.shape[0] - 1], radius=30, fill=255)
save_rgba(body_clean, np.array(mimg), "bid-body.png")

# ---------------- stepper: two dark plates, cartouche, two coloured discs ---
# left dark plate «۱۰۰»: ref x 114..270, y 1162..1320
book = R(114, 270, 1162, 1320)
book_clean = strip_fill(book, (132 - 114, 224 - 114, 1216 - 1162, 1268 - 1162),
                        glyph_thresh=118, pad=3, band=(1216, 1268))
save_rgba(book_clean, circle_alpha(book.shape[1], book.shape[0], 2.0), "bid-book.png")

# amber «−» disc: ref x 292..390, y 1212..1302 — no baked text, cut as a disc
minus = R(292, 390, 1212, 1302)
save_rgba(minus, circle_alpha(minus.shape[1], minus.shape[0], 2.0), "bid-minus.png")

# central cartouche: ref x 447..712, y 1176..1322
cart = R(447, 712, 1176, 1322)
cart_clean = strip_fill(cart, (500 - 447, 700 - 447, 1200 - 1176, 1300 - 1176),
                        glyph_thresh=125, pad=4)
save_rgba(cart_clean, np.full((cart.shape[0], cart.shape[1]), 255, np.uint8), "bid-cart.png")

# green «+» disc: ref x 724..836, y 1208..1306 — static, cut as a disc
plus = R(724, 836, 1208, 1306)
save_rgba(plus, circle_alpha(plus.shape[1], plus.shape[0], 2.0), "bid-plus.png")

# right dark plate «شلم»: ref x 838..966, y 1162..1320
sh = R(838, 966, 1162, 1320)
sh_clean = strip_fill(sh, (872 - 838, 946 - 838, 1222 - 1162, 1268 - 1162),
                      glyph_thresh=118, pad=3, band=(1222, 1268))
save_rgba(sh_clean, circle_alpha(sh.shape[1], sh.shape[0], 2.0), "bid-shlem.png")

# ---------------- buttons ---------------------------------------------------
save_rgba(R(114, 492, 1412, 1530), np.full((119, 379), 255, np.uint8), "bid-pass.png")
save_rgba(R(586, 966, 1412, 1530), np.full((119, 381), 255, np.uint8), "bid-ok.png")

# ---------------- geometry report -------------------------------------------
print("sheet fractions (x, y) of design width %d  [L=%d T=%d]" % (SW, L, T))
for nm, (x0, x1, y0, y1) in (
        ("head", (37, 1043, 812, 946)),
        ("body", (41, 1039, 946, 1600)),
        ("book", (114, 270, 1162, 1320)),
        ("minus", (292, 390, 1212, 1302)),
        ("cart", (447, 712, 1176, 1322)),
        ("plus", (724, 836, 1208, 1306)),
        ("shlem", (838, 966, 1162, 1320)),
        ("pass", (114, 492, 1412, 1530)),
        ("ok", (586, 966, 1412, 1530))):
    fx0, fy0 = (x0 - L) / SW, (y0 - T) / SW
    fx1, fy1 = (x1 + 1 - L) / SW, (y1 + 1 - T) / SW
    print("  %-6s left %.4f top %.4f w %.4f h %.4f" % (nm, fx0, fy0, fx1 - fx0, fy1 - fy0))

# glyph metrics the HTML text must reproduce
a = src
gold = (a[..., 0] > 150) & (a[..., 1] > 110) & (a[..., 2] < 150) & (a[..., 0] - a[..., 2] > 55)
for nm, (x0, x1, y0, y1) in (("cart-value 150", (447, 712, 1180, 1310)),
                             ("book-value 100", (114, 270, 1190, 1290)),
                             ("shlem-word", (838, 966, 1200, 1285))):
    m = gold[y0:y1 + 1, x0:x1 + 1]
    ys = np.where(m.sum(axis=1) > 1)[0]
    xs = np.where(m.sum(axis=0) > 1)[0]
    if len(ys):
        print("  %-16s glyphs x %d..%d (w %d)  y %d..%d (h %d)" % (
            nm, x0 + xs.min(), x0 + xs.max(), xs.max() - xs.min() + 1,
            y0 + ys.min(), y0 + ys.max(), ys.max() - ys.min() + 1))
