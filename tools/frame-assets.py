# -*- coding: utf-8 -*-
"""Cut the new camera-frame design (frame.png) into the app's seat assets.

His PSD gives the pieces, frame.png is the assembled mock-up.  This script:

  * finds each frame's rounded-square ring and its inner window (the flood-filled
    hole), so the ring can be re-anchored to exactly the centre the old circular
    ring occupied;
  * crops ONE canvas per variant (gold = my team, silver = the opponents) with a
    fixed size, so both variants share one box in CSS;
  * erases only the slots the app must draw itself — the player's name on the
    plate and the trick count inside the star badge — by diffusing the real
    pixels inwards (nothing outside a mask changes);
  * lifts the mic-off icon out as its own layer, because mute is a state;
  * prints the CSS percentages for every live slot.

Writes D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\sf-*.png and a proof
sheet at D:\\shelem\\.psd-new\\sf-proof.png.
"""
import json
import os
import numpy as np
from PIL import Image, ImageDraw

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t"
PROOF = "D:\\shelem\\.psd-new\\sf-proof.png"

WIN = {"gold": (248, 512, 702, 1028), "silver": (808, 512, 1262, 1028)}
# ink rects of the two baked dynamic values (reference / frame.png px)
TEXT = {"gold": (437, 932, 538, 984), "silver": (1008, 933, 1078, 984)}
BADGE = {"gold": (350, 916, 435, 998), "silver": (916, 913, 1000, 993)}
MIC = {"gold": (566, 851, 642, 927), "silver": (1123, 851, 1197, 927)}
MARGIN = (8, 48, 8, 24)          # around the ring box: left, top, right, bottom
# bottom 24: the star badge on the plate hangs ~7 px below the plate's rim in his
# art (gold badge 923..991 against a canvas bottom of 984 with a 16 px margin), so
# 16 sliced its lower point off flat.  24 keeps the whole star inside the canvas.
ALPHA_T = 10

im = Image.open(SRC).convert("RGBA")
A = np.asarray(im).astype(np.float32)
H, W = A.shape[:2]
al = A[..., 3]
R, G, B = A[..., 0], A[..., 1], A[..., 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B
ink = al > ALPHA_T


def boxblur1d(a, r, axis):
    a = np.moveaxis(a, axis, 0)
    p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)], 0)
    c = np.cumsum(p, 0, dtype=np.float64)
    c = np.concatenate([np.zeros((1,) + c.shape[1:]), c], 0)
    n = 2 * r + 1
    return np.moveaxis((c[n:] - c[:-n]) / n, 0, axis)


def inpaint(img, mask, window, opaque, iters=4000):
    """Diffuse known pixels into the mask; only opaque pixels count as known, so a
    hole outside the plate can never bleed its emptiness into the fill."""
    y0, y1, x0, x1 = window
    sub = img[y0:y1, x0:x1].astype(np.float64).copy()
    m = mask[y0:y1, x0:x1].copy()
    known = (~m) & opaque[y0:y1, x0:x1]
    offs = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
    it = 0
    for it in range(iters):
        if known.all():
            break
        acc = np.zeros_like(sub)
        cnt = np.zeros(sub.shape[:2], np.float64)
        for dy, dx in offs:
            acc += np.roll(np.roll(sub, dy, 0), dx, 1) * np.roll(np.roll(known, dy, 0), dx, 1)[..., None]
            cnt += np.roll(np.roll(known, dy, 0), dx, 1)
        upd = m & (cnt > 0)
        if not upd.any():
            break
        sub[upd] = acc[upd] / cnt[upd][:, None]
        known |= upd
    img[y0:y1, x0:x1] = sub
    return it, bool(known.all())


def smooth_in_mask(img, mask, r, passes):
    for _ in range(passes):
        img[mask] = boxblur1d(boxblur1d(img, r, 0), r, 1)[mask]


def label(mask, min_area):
    from collections import deque
    ys, xs = np.nonzero(mask)
    S = set(zip(ys.tolist(), xs.tolist()))
    seen, out = set(), []
    for p in list(S):
        if p in seen:
            continue
        q = deque([p]); seen.add(p); n = 0
        y0 = y1 = p[0]; x0 = x1 = p[1]
        while q:
            y, x = q.popleft(); n += 1
            y0 = min(y0, y); y1 = max(y1, y); x0 = min(x0, x); x1 = max(x1, x)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    t = (y + dy, x + dx)
                    if t in S and t not in seen:
                        seen.add(t); q.append(t)
        if n >= min_area:
            out.append((n, x0, y0, x1, y1))
    return sorted(out, key=lambda t: -t[0])


def hole_box(name):
    """the inner window: transparent and unreachable from the window's border"""
    x0, y0, x1, y1 = WIN[name]
    sub = al[y0:y1, x0:x1] <= ALPHA_T
    from collections import deque
    reach = np.zeros_like(sub)
    h, w = sub.shape
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if sub[y, x] and not reach[y, x]:
                reach[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if sub[y, x] and not reach[y, x]:
                reach[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and sub[yy, xx] and not reach[yy, xx]:
                reach[yy, xx] = True; q.append((yy, xx))
    hole = sub & ~reach
    comps = label(hole, 500)
    n, hx0, hy0, hx1, hy1 = comps[0]
    return hx0 + x0, hy0 + y0, hx1 + x0, hy1 + y0


def thickness(hb, name):
    """How thick the ring is.  Left/right read straight across the window's middle
    row.  Top/bottom cannot: his LIVE badge sits over the top bar and his plate
    over the bottom one, so the ink runs through them.  Those two are read as the
    *thinnest* column over the window's central span, which is the straight bar —
    the corners and the covered columns are only ever thicker."""
    hx0, hy0, hx1, hy1 = hb
    cy = (hy0 + hy1) // 2
    x = hx0 - 1
    while ink[cy, x]:
        x -= 1
    t_left = hx0 - (x + 1)
    x = hx1 + 1
    while ink[cy, x]:
        x += 1
    t_right = x - 1 - hx1
    cx = (hx0 + hx1) // 2
    ts, bs = [], []
    span = hx1 - hx0 + 1
    for x in range(hx0 + int(span * 0.08), hx1 - int(span * 0.08)):
        y = hy0 - 1
        while ink[y, x]:
            y -= 1
        ts.append(hy0 - (y + 1))
        y = hy1 + 1
        while ink[y, x]:
            y += 1
        bs.append(y - 1 - hy1)
    t_top = min(ts) if ts else 0
    t_bot = min(bs) if bs else 0
    print("%-6s ring thickness L%d R%d T%d B%d   window %dx%d" %
          (name, t_left, t_right, t_top, t_bot, hx1 - hx0 + 1, hy1 - hy0 + 1))
    return t_left, t_right, t_top, t_bot


geo = {}
canvases = {}
frame_w = frame_h = None
for name in ("gold", "silver"):
    hb = hole_box(name)
    tl, tr, tt, tb = thickness(hb, name)
    ring = (hb[0] - tl, hb[1] - tt, hb[2] + tr, hb[3] + tb)
    rw, rh = ring[2] - ring[0] + 1, ring[3] - ring[1] + 1
    if frame_w is None:
        frame_w, frame_h = rw + MARGIN[0] + MARGIN[2], rh + MARGIN[1] + MARGIN[3]
    ox, oy = ring[0] - MARGIN[0], ring[1] - MARGIN[1]
    print("%-6s ring box %s  %dx%d  -> canvas %dx%d at (%d,%d)" %
          (name, ring, rw, rh, frame_w, frame_h, ox, oy))
    canvases[name] = (ox, oy)
    geo[name] = dict(ring=[MARGIN[0], MARGIN[1], MARGIN[0] + rw - 1, MARGIN[1] + rh - 1],
                     window=[hb[0] - ox, hb[1] - oy, hb[2] - ox, hb[3] - oy])

CW, CH = frame_w, frame_h
files = {}
for name in ("gold", "silver"):
    ox, oy = canvases[name]
    img = A[oy:oy + CH, ox:ox + CW].copy()
    alpha = (al[oy:oy + CH, ox:ox + CW] > ALPHA_T).astype(np.uint8)

    # --- the mic icon leaves the frame: mute is a state, not decoration
    mx0, my0, mx1, my1 = MIC[name]
    mx0, my0, mx1, my1 = mx0 - ox, my0 - oy, mx1 - ox, my1 - oy
    mic_layer = img[max(0, my0):my1, max(0, mx0):mx1, :3].copy()
    mic_alpha = alpha[max(0, my0):my1, max(0, mx0):mx1].copy()
    Image.fromarray(np.dstack([mic_layer.clip(0, 255).astype(np.uint8),
                               mic_alpha * 255]), "RGBA").save(
        os.path.join(DST, "sf-mic-off.png"))
    alpha[my0:my1, mx0:mx1] = 0
    img[my0:my1, mx0:mx1, 3] = 0

    # --- the name on the plate.  His plate is NOT a flat field: it carries its
    # own shading and the letters sit on a soft shadow, so a plane fitted to the
    # surroundings leaves a bright blotch.  Instead the hole is closed over both
    # the ink and its shadow and then relaxed with Laplace — a fill that way can
    # only take values its own boundary already has, so the plate's shading flows
    # straight through and nothing of the letters survives anywhere.
    tx0, ty0, tx1, ty1 = TEXT[name]
    tx0, ty0, tx1, ty1 = tx0 - ox, ty0 - oy, tx1 - ox, ty1 - oy
    sub_lum = lum[oy:oy + CH, ox:ox + CW]
    op = alpha > 0
    gradclip = np.zeros((CH, CW), bool)
    gradclip[ty0:ty1, tx0:tx1] = True          # his own ink box + its margin
    reg = np.zeros((CH, CW), bool)
    reg[max(0, ty0 - 12):ty1 + 12, max(0, tx0 - 12):tx1 + 12] = True
    reg &= op
    cand = reg & (sub_lum > 55)                # the white ink
    rowbase = np.full(CH, np.nan)
    for yy in range(max(0, ty0 - 14), min(CH, ty1 + 14)):
        sel = reg[yy] & ~cand[yy]              # the plate's own pixels in this row
        v = sub_lum[yy][sel]
        if v.size >= 8:
            rowbase[yy] = np.median(v)
    idx = np.arange(CH)
    ok = ~np.isnan(rowbase)
    rowbase = np.interp(idx, idx[ok], rowbase[ok])
    dev = np.abs(sub_lum - rowbase[:, None])
    grad = gradclip & (cand | (dev > 8))       # ink and the shadow it casts
    for _ in range(2):
        grad = grad | np.roll(grad, 1, 0) | np.roll(grad, -1, 0) | np.roll(grad, 1, 1) | np.roll(grad, -1, 1)
    grad &= gradclip & op
    print("\n%-6s name ink    %d px" % (name, int(grad.sum())))
    before = sub_lum[grad].copy()
    ys, xs = np.nonzero(grad)
    y0b, y1b = max(0, ys.min() - 4), min(CH, ys.max() + 5)
    x0b, x1b = max(0, xs.min() - 4), min(CW, xs.max() + 5)
    box = (slice(y0b, y1b), slice(x0b, x1b))
    g = grad[box]
    f = img[box][..., :3].astype(np.float64)
    # start the hole at its row's own level, then relax
    yy_idx = np.nonzero(g)[0]
    f[g] = np.repeat(rowbase[y0b:y1b][yy_idx], 3).reshape(-1, 3)
    for it in range(6000):
        nb = (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1)) * 0.25
        f[g] = nb[g]
    tin = img[box]
    tin[..., :3] = f.clip(0, 255).astype(np.uint8)
    smooth_in_mask(img, grad, 3, 1)
    now = (img[..., :3] @ np.array([0.299, 0.587, 0.114]))[grad]
    print("       name pixels: lum before %.1f (max %.1f) -> after %.1f (max %.1f)"
          "  [row level %.1f..%.1f]" %
          (before.mean(), before.max(), now.mean(), now.max(),
           rowbase[ys.min()], rowbase[ys.max()]))

    Y, X = np.mgrid[0:CH, 0:CW]
    # --- the number inside the star badge.  The star's centre is a smooth mound,
    # so every erased pixel is rebuilt from the *same radius* of the star itself,
    # turned to an angle the digit never touched.
    bx0, by0, bx1, by1 = BADGE[name]
    bx0, by0, bx1, by1 = bx0 - ox, by0 - oy, bx1 - ox, by1 - oy
    bsub = np.zeros((CH, CW), bool)
    bsub[by0:by1, bx0:bx1] = (sub_lum[by0:by1, bx0:bx1] < 120) & op[by0:by1, bx0:bx1]
    digit = np.zeros((CH, CW), bool)
    dx0 = dy0 = 10 ** 6
    dx1 = dy1 = -1
    for n, x0, y0, x1, y1 in label(bsub, 25):
        if n > 300:
            continue                      # the star's own dark rim
        if x0 <= bx0 + 12 or y0 <= by0 + 12 or x1 >= bx1 - 12 or y1 >= by1 - 12:
            continue
        digit[y0:y1 + 1, x0:x1 + 1] = True
        dx0, dy0, dx1, dy1 = min(dx0, x0), min(dy0, y0), max(dx1, x1), max(dy1, y1)
        print("       digit comp area=%d box=(%d,%d,%d,%d)" % (n, x0, y0, x1, y1))
    cx, cy = (bx0 + bx1) / 2.0, (by0 + by1) / 2.0
    r = np.hypot(X - cx, Y - cy)
    digit &= r < 26
    # rebuild each erased pixel from the star's own pixels at the same radius:
    # at any radius the digit covers only part of the circle, so the band's
    # median is the star's colour there — the mound comes back untouched.
    import bisect
    ry, rx = np.nonzero(op & ~digit & (r < 44))
    rad = np.hypot(rx - cx, ry - cy)
    o = np.argsort(rad)
    rad_s, ry_s, rx_s = rad[o], ry[o], rx[o]
    ys, xs = np.nonzero(digit)
    empty = 0
    for y, x in zip(ys, xs):
        rr = np.hypot(x - cx, y - cy)
        picked = None
        for lo, hi in ((rr - 2.5, rr + 2.5), (rr + 2.5, rr + 8.0),
                       (max(0.0, rr - 8.0), max(0.0, rr - 2.5)),
                       (rr + 8.0, rr + 18.0), (0.0, 44.0)):
            i0 = bisect.bisect_left(rad_s, lo)
            i1 = bisect.bisect_right(rad_s, hi)
            if i1 > i0:
                picked = np.median(img[ry_s[i0:i1], rx_s[i0:i1], :3], 0)
                break
        if picked is None:
            empty += 1
        else:
            img[y, x, :3] = picked
    print("%-6s digit ink   %d px   comps box=(%d,%d,%d,%d)  unfilled=%d" %
          (name, int(digit.sum()), dx0, dy0, dx1, dy1, empty))
    smooth_in_mask(img, digit, 2, 1)

    # --- his two baked LIVE labels.  He asked for no permanent LIVE label on the
    # frames: the green pill on the top rail and the navy "● LIVE" chip inside the
    # window both come out, and the live state (bid / پاس) is drawn in CSS only
    # while the auction is running.
    sub = img.astype(np.float64)
    R8, G8, B8 = sub[..., 0], sub[..., 1], sub[..., 2]
    A8 = alpha * 255.0
    # the rail's own rows, read off a column the pill never reached (the first
    # opaque run downwards is the outer rim's top band)
    col = alpha[:, 60] > 0
    yy = 30
    while yy < 140 and not col[yy]:
        yy += 1
    bar0 = yy
    while yy < 140 and col[yy]:
        yy += 1
    bar1 = yy - 1
    # the navy chip lives in the window's top strip: keep the mask off his name
    # plate and the rest of the frame, which are navy too
    top = np.zeros((CH, CW), bool)
    top[bar0 - 30:bar1 + 60, :] = True
    greenish = (A8 > 25) & (G8 - np.maximum(R8, B8) > 10)
    navy = ((A8 > 25) & (B8 - R8 > 8) & (B8 > 45) & (R8 < 110)) & top
    # his pill is the only strong green on the whole frame: take that component,
    # so a stray greenish pixel elsewhere can never widen the erase
    strong = (A8 > 60) & (G8 - np.maximum(R8, B8) > 25) & top
    pill = np.zeros((CH, CW), bool)
    best = 0
    for n, x0, y0, x1, y1 in label(strong, 200):
        if x0 > 80 and x1 < 360 and y0 < 130 and n > best:
            best = n
            pill[y0:y1 + 1, x0:x1 + 1] = True
    py, px = np.nonzero(pill)
    gx0, gx1, gy1 = int(px.min()), int(px.max()), int(py.max())
    print("%-6s pill      strong green bbox x %d..%d y %d..%d" %
          (name, gx0, gx1, int(py.min()), gy1))
    pad = 30
    X0, X1 = max(0, gx0 - pad), min(CW - 1, gx1 + pad)
    # 1. everything above and below the rail in the pill's column span is only his
    #    glow or the navy chip -> fully transparent
    alpha[0:bar0, X0:X1 + 1] = 0
    ny, nx = np.nonzero(navy)
    ny1 = int(ny.max()) if ny.size else bar1
    alpha[bar1 + 1:min(CH, max(gy1, ny1) + pad + 1), X0:X1 + 1] = 0
    # 2. the navy chip's own footprint left of that span (it is a rounded chip, so
    #    clear its mask dilated by 2 rather than a rectangle)
    chip = np.zeros((CH, CW), bool)
    chip[:, X0:X1 + 1] = navy[:, X0:X1 + 1]
    chip[:, 0:X0] = navy[:, 0:X0]
    for _ in range(2):
        chip = (chip | np.roll(chip, 1, 0) | np.roll(chip, -1, 0)
                | np.roll(chip, 1, 1) | np.roll(chip, -1, 1))
    alpha[chip] = 0
    # 3. the rail itself: rebuilt row by row from the clean metal either side
    for y in range(bar0, bar1 + 1):
        xl, xr = None, None
        x = X0 - 1
        while x > 0:
            if alpha[y, x] > 0 and not greenish[y, x] and not navy[y, x]:
                xl = x
                break
            x -= 1
        x = X1 + 1
        while x < CW - 1:
            if alpha[y, x] > 0 and not greenish[y, x] and not navy[y, x]:
                xr = x
                break
            x += 1
        if xl is None or xr is None:
            continue
        vl = sub[y, xl, :3].copy()
        vr = sub[y, xr, :3].copy()
        for x in range(X0, X1 + 1):
            t = (x - xl) / float(xr - xl)
            img[y, x, :3] = (vl * (1 - t) + vr * t).clip(0, 255).astype(np.uint8)
        alpha[y, X0:X1 + 1] = 1
    left = int(((greenish | navy) & (alpha > 0)).sum())
    print("%-6s labels    green pill x %d..%d  rail rows %d..%d  navy chip %d px"
          "  -> %d label px left" % (name, gx0, gx1, bar0, bar1, int(navy.sum()), left))

    # --- the small star at the right end of the name capsule (he wants it gone)
    op2 = alpha > 0
    rowbase2 = np.zeros(CH)
    for yy in range(max(0, ty0 - 8), min(CH, ty1 + 8)):
        sel = op2[yy] & ~((sub_lum[yy] > 140))
        v = sub_lum[yy][sel]
        if v.size >= 6:
            rowbase2[yy] = np.median(v)
    capbox = np.zeros((CH, CW), bool)
    capbox[max(0, ty0 - 4):ty1 + 4, tx1 + 4:min(CW, tx1 + 52)] = True
    warm = capbox & op2 & (sub_lum > 140) & (img[..., 0] > 150) & (img[..., 0] - img[..., 2] > 50)
    star = np.zeros((CH, CW), bool)
    for n, x0, y0, x1, y1 in label(warm, 60):
        if x0 <= tx1 + 5 or y0 <= ty0 - 3 or y1 >= ty1 + 3:
            continue                    # the capsule's own rim, not the star
        star[y0:y1 + 1, x0:x1 + 1] = True
        print("       star comp area=%d box=(%d,%d,%d,%d)" % (n, x0, y0, x1, y1))
    if star.any():
        sy, sx = np.nonzero(star)
        sy0, sy1 = int(sy.min()), int(sy.max())
        bx0, bx1 = int(sx.min()) - 9, int(sx.max()) + 9
        by0, by1 = max(0, sy0 - 7), min(CH, sy1 + 8)
        # the capsule's own right-hand field — the fill may only take values this
        # field already has, so the plate's shading flows through the old star
        reg = np.zeros((CH, CW), bool)
        reg[max(0, ty0 - 4):min(CH, ty1 + 4), min(CW, tx1 + 4):min(CW, bx1 + 26)] = True
        reg &= op
        clip = np.zeros((CH, CW), bool)
        clip[by0:by1, max(0, bx0):bx1] = True
        base = np.full(CH, np.nan)
        for yy in range(max(0, ty0 - 4), min(CH, ty1 + 4)):
            sel = reg[yy] & ~clip[yy]
            v = sub_lum[yy][sel]
            if v.size >= 6:
                base[yy] = np.median(v)
        ii = np.arange(CH)
        okb = ~np.isnan(base)
        base = np.interp(ii, ii[okb], base[okb])
        dev = np.abs(sub_lum - base[:, None])
        grad = clip & reg & ((sub_lum > 130) | (dev > 7))
        for _ in range(2):
            grad = (grad | np.roll(grad, 1, 0) | np.roll(grad, -1, 0)
                    | np.roll(grad, 1, 1) | np.roll(grad, -1, 1))
        grad &= reg
        gy2, gx2 = np.nonzero(grad)
        y0b, y1b = max(0, gy2.min() - 3), min(CH, gy2.max() + 4)
        x0b, x1b = max(0, gx2.min() - 3), min(CW, gx2.max() + 4)
        f = img[y0b:y1b, x0b:x1b, :3].astype(np.float64)
        g = grad[y0b:y1b, x0b:x1b]
        yy_idx = np.nonzero(g)[0]
        f[g] = np.repeat(base[y0b:y1b][yy_idx], 3).reshape(-1, 3)
        for it in range(6000):
            nb = (np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1)
                  + np.roll(f, -1, 1)) * 0.25
            f[g] = nb[g]
        tin = img[y0b:y1b, x0b:x1b]
        tin[..., :3] = f.clip(0, 255).astype(np.uint8)
        smooth_in_mask(img, grad, 3, 1)
        print("%-6s star      %d px erased (fill %d px), rows %d..%d" %
              (name, int(star.sum()), int(grad.sum()), sy0, sy1))
    else:
        print("%-6s star      NOT FOUND" % name)

    out = os.path.join(DST, "sf-%s.png" % name)
    Image.fromarray(np.dstack([img[..., :3].clip(0, 255).astype(np.uint8),
                               alpha * 255]), "RGBA").save(out)
    files[name] = out
    geo[name].update(text=[tx0, ty0, tx1, ty1],
                     digit=[dx0, dy0, dx1, dy1] if dx1 > 0 else [bx0, by0, bx1, by1],
                     badge=[bx0, by0, bx1, by1],
                     mic=[mx0, my0, mx1, my1],
                     mic_h=mic_alpha.shape[0], mic_w=mic_alpha.shape[1])
    print("       wrote", out)

# ---------------------------------------------------------------- CSS numbers
print("\ncanvas %d x %d   (ratio to the ring's own width %.5f / %.5f)" %
      (CW, CH, CW / (geo["gold"]["ring"][2] - geo["gold"]["ring"][0] + 1),
       CH / (geo["gold"]["ring"][2] - geo["gold"]["ring"][0] + 1)))
ring = geo["gold"]["ring"]
ring_cx = (ring[0] + ring[2]) / 2.0
ring_cy = (ring[1] + ring[3]) / 2.0
print("ring centre in canvas: (%.1f, %.1f) of %dx%d" % (ring_cx, ring_cy, CW, CH))
for name in ("gold", "silver"):
    g = geo[name]
    def pc(rect, tag):
        x0, y0, x1, y1 = rect
        print("   %-6s %-6s left %.2f%% top %.2f%%  w %.2f%% h %.2f%%  (centre %.2f%%, %.2f%%)" %
              (name, tag, x0 / CW * 100, y0 / CH * 100, (x1 - x0 + 1) / CW * 100,
               (y1 - y0 + 1) / CH * 100, (x0 + x1 + 1) / 2 / CW * 100, (y0 + y1 + 1) / 2 / CH * 100))
    for tag in ("ring", "window", "text", "digit", "mic"):
        pc(g[tag], tag)
json.dump(geo, open("D:\\shelem\\.psd-new\\sf-geo.json", "w"), indent=1)

# ------------------------------------------------------------------- proof
tiles = []
for name in ("gold", "silver"):
    c = Image.open(files[name]).convert("RGBA")
    bg = Image.new("RGB", c.size, (26, 26, 26))
    bg.paste(c, (0, 0), c)
    tiles.append((name, bg.crop((0, int(CH * 0.78), CW, CH)).resize((CW * 3, int(CH * 0.22) * 3), Image.NEAREST)))
w = max(t[1].width for t in tiles)
h = sum(t[1].height for t in tiles) + 20 * len(tiles)
sheet = Image.new("RGB", (w, h), (238, 238, 238))
d = ImageDraw.Draw(sheet)
y = 0
for name, t in tiles:
    d.text((4, y + 4), "%s  plate + badge (cleaned)" % name, fill=(0, 0, 0))
    sheet.paste(t, (0, y + 18))
    y += t.height + 20
sheet.save(PROOF)
print("\nproof ->", PROOF)
