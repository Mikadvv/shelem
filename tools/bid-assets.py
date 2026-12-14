# -*- coding: utf-8 -*-
"""Crop the bid-sheet art layers out of the reference app screenshot.

Produces (all saved to D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\):
  bid-head.png  gold header band, label inpainted out (rounded top corners)
  bid-body.png  dark olive damask body, both text lines inpainted out
  bid-books.png row of 5 stepper controls, all values inpainted out
  bid-pass.png  gold glossy pill button, baked «پاس»
  bid-ok.png    green glossy pill button, baked «تایید»
plus a 2x debug composite in .psd-new.
"""
import os
import numpy as np
from PIL import Image, ImageDraw


def dilate(mask, k=3):
    """Binary dilation with a (2k+1)^2 box, pure numpy (PIL filters segfault here)."""
    m = mask.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx == 0 and dy == 0:
                continue
            m |= np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
    return m

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
REF2 = "D:\\shelem\\docs\\screens\\reference\\04-auction-110.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
DBG = "D:\\shelem\\.psd-new"

# ---- design sheet frame (measured from the reference shots) ----
L, R, T, B = 37, 1043, 812, 1617        # design sheet rect in reference px
SW = R - L + 1                          # 1007
MARGIN = 96                             # left/right pad material used for inpainting

src = np.asarray(Image.open(REF).convert("RGB")).astype(np.float32)
src = src[T:B + 1, L:R + 1]             # design-local coords, origin at (L,T)
SH = src.shape[0]
print("design sheet %dx%d" % (SW, SH))

# region rects in reference px -> local  (x0, x1, y0, y1)
def loc(x0, x1, y0, y1):
    return (x0 - L, x1 - L, y0 - T, y1 - T)

HEAD = loc(37, 1043, 812, 946)          # gold header band  (135 px tall incl. bevel)
BODY = loc(41, 1039, 946, 1600)         # dark olive body incl. gold frame
BOOKS = loc(53, 1027, 1150, 1330)       # stepper row
PASS = loc(114, 492, 1412, 1530)        # gold pill (with text)
OK = loc(586, 966, 1412, 1530)          # green pill (with text)
BTN_ROW = loc(0, 1080, 1412, 1530)

def bright_mask(img, lo=150):
    return img.max(axis=2) > lo

def inpaint(block, mask, ctx=16, pad=2):
    """Row-wise inpaint: fill masked x-runs with the median of the nearest
    unmasked pixels just outside each run (context from the same row)."""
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
            l0 = max(0, s - ctx - pad)
            l1 = max(0, s - 1)
            r0 = min(w - 1, e + 1)
            r1 = min(w, e + ctx + pad)
            left = block[y, l0:l1 + 1] if l1 >= l0 else None
            right = block[y, r0:r1] if r1 > r0 else None
            if left is not None and len(left) and right is not None and len(right):
                fill = (np.median(left, axis=0) + np.median(right, axis=0)) / 2.0
            elif left is not None and len(left):
                fill = np.median(left, axis=0)
            elif right is not None and len(right):
                fill = np.median(right, axis=0)
            else:
                continue
            out[y, s:e + 1] = fill
    return out

def nearest_fill(block, mask, radius=26):
    """Fill masked pixels by copying the horizontally nearest unmasked pixel."""
    h, w, _ = block.shape
    out = block.copy()
    idx = np.arange(w)
    for y in range(h):
        m = mask[y]
        if not m.any():
            continue
        good = np.where(~m)[0]
        if len(good) == 0:
            continue
        # nearest good x for each x
        pos = np.searchsorted(good, idx)
        pos = np.clip(pos, 1, len(good) - 1)
        a = good[pos - 1]
        b = good[pos]
        pick = np.where(np.abs(idx - a) <= np.abs(idx - b), a, b)
        pick = np.where(m, pick, idx)
        out[y] = block[y][pick]
    return out

def round_corners(img, r, top=True, bottom=False):
    a = np.array(img)
    h, w, _ = a.shape
    alpha = np.full((h, w), 255, np.uint8)
    m = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(m)
    if top:
        d.rounded_rectangle([0, 0, w - 1, 2 * r], radius=r, fill=255)
    if bottom:
        d.rounded_rectangle([0, h - 1 - 2 * r, w - 1, h - 1], radius=r, fill=255)
    if not top and not bottom:
        d.rectangle([0, 0, w - 1, h - 1], fill=255)
    mm = np.array(m).astype(np.float32) / 255.0
    if top and bottom:
        alpha = (mm * 255).astype(np.uint8)
    elif top:
        alpha = np.minimum(alpha, (mm * 255).astype(np.uint8))
    elif bottom:
        alpha = np.minimum(alpha, (mm * 255).astype(np.uint8))
    a = np.dstack([a[:, :, :3], alpha])
    return Image.fromarray(a, "RGBA")

os.makedirs(DST, exist_ok=True)

# ---------------- header ----------------
x0, x1, y0, y1 = HEAD
head = src[y0:y1 + 1, x0:x1 + 1].copy()
# glyphs are the dark-brown lettering on a bright gold band: discriminate on the
# blue channel, which is ~25 in the lettering and >70 anywhere on the gradient.
hblue = head[:, :, 2].astype(np.float32)
hm = hblue < (np.percentile(hblue, 55) + 18)
hm = dilate(hm, 4)
head_clean = inpaint(head, hm, ctx=40)
print("header %dx%d  text px=%d" % (head.shape[1], head.shape[0], hm.sum()))# crop tighter to the gold block only
head_img = Image.fromarray(np.clip(head_clean, 0, 255).astype(np.uint8))
head_img = round_corners(head_img, 34, top=True, bottom=False)
head_img.save(os.path.join(DST, "bid-head.png"))

# ---------------- body ----------------
x0, x1, y0, y1 = BODY
body = src[y0:y1 + 1, x0:x1 + 1].copy()
# text zones (reference px) -> local
TEXT_ZONES = [(60, 1020, 952, 1024), (60, 1020, 1082, 1126)]
bm = np.zeros(body.shape[:2], bool)
for (a0, a1, b0, b1) in TEXT_ZONES:
    bm[max(0, b0 - T):b1 - T, max(0, a0 - L):a1 - L] = True
body_clean = inpaint(body, bm, ctx=26)
print("body %dx%d  text px=%d" % (body.shape[1], body.shape[0], bm.sum()))
body_img = Image.fromarray(np.clip(body_clean, 0, 255).astype(np.uint8))
body_img = round_corners(body_img, 30, top=True, bottom=True)
body_img.save(os.path.join(DST, "bid-body.png"))

# ---------------- books (stepper) ----------------
x0, x1, y0, y1 = BOOKS
books = src[y0:y1 + 1, x0:x1 + 1].copy()
bmask = bright_mask(books, 130)
bmask = dilate(bmask, 4)
books_clean = inpaint(books, bmask, ctx=30)
print("books %dx%d  bright px=%d" % (books.shape[1], books.shape[0], bmask.sum()))
Image.fromarray(np.clip(books_clean, 0, 255).astype(np.uint8)).save(os.path.join(DST, "bid-books.png"))

# ---------------- buttons ----------------
for tag, rect in (("bid-pass.png", PASS), ("bid-ok.png", OK)):
    x0, x1, y0, y1 = rect
    Image.fromarray(np.clip(src[y0:y1 + 1, x0:x1 + 1], 0, 255).astype(np.uint8)).save(os.path.join(DST, tag))

# ---------------- debug: splice cleaned parts back ----------------
dbg = np.array(Image.open(REF).convert("RGB")).copy()
def splice(dst, clean, rect):
    x0, x1, y0, y1 = rect
    dst[T + y0:T + y1 + 1, L + x0:L + x1 + 1] = np.clip(clean, 0, 255).astype(np.uint8)

splice(dbg, head_clean, HEAD)
splice(dbg, body_clean, BODY)
splice(dbg, books_clean, BOOKS)
crop = dbg[760:1700, 0:1080]
Image.fromarray(crop).resize((crop.shape[1] * 2, crop.shape[0] * 2), Image.LANCZOS).save(os.path.join(DBG, "bid-clean-check.png"))
print("saved debug composite: bid-clean-check.png (2160x1880)")
print("sheet fractions (of design width %d, y from dialog top):" % SW)
for nm, rc in (("head", HEAD), ("body", BODY), ("books", BOOKS), ("pass", PASS), ("ok", OK)):
    print("  %-6s x %.4f..%.4f  y %.4f..%.4f" % (
        nm, rc[0] / SW, (rc[1] + 1) / SW, rc[2] / SW, (rc[3] + 1) / SW))
