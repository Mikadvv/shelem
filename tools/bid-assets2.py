# -*- coding: utf-8 -*-
"""Build the bid-sheet art layers from the reference app screenshot (v2).

Each control is cut out of the reference at native design resolution. Only the
*baked, dynamic* glyphs (the two bid values and the word شلم) are cleared, so the
live values can be drawn as HTML text on top; everything else keeps the exact
design pixels.  Radial pieces are cut as circles with an alpha mask so no
rectangular background patch is carried along.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
DBG = "D:\\shelem\\.psd-new"

L, T = 37, 812                 # design-sheet origin in reference px
SW = 1007                      # design-sheet width (x 37..1043)

src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)

def R(x0, x1, y0, y1):
    """reference-px rect -> array slice (x0,x1,y0,y1 absolute)"""
    return src[y0:y1 + 1, x0:x1 + 1]

def dilate(mask, k):
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx or dy:
                m |= np.roll(np.roll(mask, dy, 0), dx, 1)
    return m

def inpaint(block, mask, ctx=30):
    h, w, _ = block.shape
    out = block.copy()
    for y in range(h):
        m = mask[y]
        if not m.any():
            continue
        x = 0
        while x < w:
            if not m[x]:
                x += 1
                continue
            s = x
            while x < w and m[x]:
                x += 1
            e = x - 1
            l1 = max(0, s - 1)
            l0 = max(0, s - 1 - ctx)
            r0 = min(w - 1, e + 1)
            r1 = min(w, e + 1 + ctx)
            segs = []
            if l1 >= l0:
                segs.append(block[y, l0:l1 + 1])
            if r1 > r0:
                segs.append(block[y, r0:r1])
            if not segs:
                continue
            fill = np.mean([np.median(s, axis=0) for s in segs], axis=0)
            out[y, s:e + 1] = fill
    return out

def circle_alpha(w, h, cx, cy, rx, ry, feather=1.2):
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    a = np.clip((1.0 - d) * (rx / max(feather, 1e-3)) + 0.5, 0.0, 1.0)
    return (a * 255).astype(np.uint8)

def save_rgba(rgb, alpha, name):
    a = np.clip(rgb, 0, 255).astype(np.uint8)
    img = Image.fromarray(np.dstack([a, alpha]), "RGBA")
    img.save(os.path.join(DST, name))
    print("  %-16s %dx%d" % (name, img.width, img.height))

os.makedirs(DST, exist_ok=True)

# ---------------------------------------------------------------- header band
# static label «پیش بینی امتیاز» stays exactly as designed, only the rectangular
# gold block is cut, with its top rounded so the panel silhouette is preserved.
head = R(37, 1043, 812, 946)
hi = Image.fromarray(np.clip(head, 0, 255).astype(np.uint8))
alpha = np.zeros(hi.size[::-1], np.uint8)
d = ImageDraw.Draw(Image.new("L", (1, 1)))  # noqa
mimg = Image.new("L", hi.size, 0)
md = ImageDraw.Draw(mimg)
md.rounded_rectangle([0, 0, hi.width - 1, 74], radius=30, fill=255)
md.rectangle([0, 40, hi.width - 1, hi.height - 1], fill=255)
alpha = np.array(mimg)
save_rgba(np.array(hi), alpha, "bid-head.png")

# ---------------------------------------------------------------- body panel
body = R(41, 1039, 946, 1600)
bh, bw = body.shape[:2]
# clear only the two text lines (they are the live/dynamic copy) using a
# vertical-context fill so the damask weave survives
bmask = np.zeros((bh, bw), bool)
for (ya, yb, xa, xb) in ((946, 1024, 48, 1000), (1078, 1130, 620, 1000)):
    bmask[ya - 946:yb - 946, xa - 41:xb - 41] = True
# keep pixels whose colour already matches the panel interior (dark damask)
bl = body.mean(axis=2)
bkeep = bl < 120
bmask &= ~bkeep
bmask = dilate(bmask, 3)
# vertical fill: for each masked pixel take the median of the columns above/below
body_clean = body.copy()
col_med_above = np.median(body[:max(1, 40)], axis=0)
for y in range(bh):
    row = bmask[y]
    if not row.any():
        continue
    xs = np.where(row)[0]
    ctx_rows = body[max(0, y - 26):y]
    ctx_rows2 = body[y + 1:y + 27]
    parts = []
    if len(ctx_rows):
        parts.append(np.median(ctx_rows[:, xs], axis=0))
    if len(ctx_rows2):
        parts.append(np.median(ctx_rows2[:, xs], axis=0))
    if parts:
        body_clean[y, xs] = np.mean(parts, axis=0)
print("  body text mask px=%d" % bmask.sum())
body_img = Image.fromarray(np.clip(body_clean, 0, 255).astype(np.uint8))
bimg = Image.new("L", body_img.size, 0)
bd = ImageDraw.Draw(bimg)
bd.rounded_rectangle([0, 0, body_img.width - 1, body_img.height - 1], radius=30, fill=255)
save_rgba(np.array(body_img), np.array(bimg), "bid-body.png")

# ---------------------------------------------------------------- stepper parts
# 1) dark book «۱۰۰»  — reference x 116..269, y 1163..1318
book = R(116, 269, 1163, 1318)
bh2, bw2 = book.shape[:2]
ax = circle_alpha(bw2, bh2, bw2 / 2.0, bh2 / 2.0, bw2 / 2.0, bh2 / 2.0)
bm = np.zeros((bh2, bw2), bool)
bm[:, 22:bw2 - 22] = book[:, 22:bw2 - 22].max(axis=2) > 140
bm = dilate(bm, 4)
bm &= ax > 200
book_clean = inpaint(book, bm, ctx=26)
print("  book glyph mask px=%d" % bm.sum())
save_rgba(book_clean, ax, "bid-book.png")

# 2) amber minus circle — x 295..387, y 1218..1296 (pure disc, no baked text)
minus = R(292, 390, 1214, 1300)
mh, mw = minus.shape[:2]
save_rgba(minus, circle_alpha(mw, mh, mw / 2.0, mh / 2.0, mw / 2.0, mh / 2.0), "bid-minus.png")

# 3) central cartouche — x 449..710, y 1178..1320
cart = R(449, 710, 1178, 1320)
ch, cw = cart.shape[:2]
cm = np.zeros((ch, cw), bool)
cm[16:ch - 16, 34:cw - 34] = cart[16:ch - 16, 34:cw - 34].max(axis=2) > 150
cm = dilate(cm, 4)
cart_clean = inpaint(cart, cm, ctx=30)
print("  cartouche glyph mask px=%d" % cm.sum())
save_rgba(cart_clean, np.full((ch, cw), 255, np.uint8), "bid-cart.png")

# 4) green plus circle — x 728..830, y 1214..1300
plus = R(724, 834, 1210, 1304)
ph, pw = plus.shape[:2]
save_rgba(plus, circle_alpha(pw, ph, pw / 2.0, ph / 2.0, pw / 2.0, ph / 2.0), "bid-plus.png")

# 5) dark book «شلم» — x 856..958, y 1163..1318
sh = R(854, 964, 1163, 1318)
shh, shw = sh.shape[:2]
ax2 = circle_alpha(shw, shh, shw / 2.0, shh / 2.0, shw / 2.0, shh / 2.0)
sm = np.zeros((shh, shw), bool)
sm[:, 24:shw - 24] = sh[:, 24:shw - 24].max(axis=2) > 140
sm = dilate(sm, 4)
sm &= ax2 > 200
sh_clean = inpaint(sh, sm, ctx=26)
print("  shlem glyph mask px=%d" % sm.sum())
save_rgba(sh_clean, ax2, "bid-shlem.png")

# ---------------------------------------------------------------- buttons
save_rgba(R(114, 492, 1412, 1530), np.full((119, 379), 255, np.uint8), "bid-pass.png")
save_rgba(R(586, 966, 1412, 1530), np.full((119, 381), 255, np.uint8), "bid-ok.png")

# ---------------------------------------------------------------- report
def frac(x, y):
    return ((x - L) / SW, (y - T) / SW)

print("\nsheet fractions (x, y) of design width %d:" % SW)
for nm, (x0, x1, y0, y1) in (
        ("head", (37, 1043, 812, 946)),
        ("body", (41, 1039, 946, 1600)),
        ("book", (116, 269, 1163, 1318)),
        ("minus", (292, 390, 1214, 1300)),
        ("cart", (449, 710, 1178, 1320)),
        ("plus", (724, 834, 1210, 1304)),
        ("shlem", (854, 964, 1163, 1318)),
        ("pass", (114, 492, 1412, 1530)),
        ("ok", (586, 966, 1412, 1530))):
    fx0, fy0 = frac(x0, y0)
    fx1, fy1 = frac(x1 + 1, y1 + 1)
    print("  %-6s left %.4f  top %.4f  w %.4f  h %.4f   (right %.4f bottom %.4f)" % (
        nm, fx0, fy0, fx1 - fx0, fy1 - fy0, fx1, fy1))
