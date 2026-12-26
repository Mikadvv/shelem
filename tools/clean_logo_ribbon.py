"""Erase the baked Â«Ù„Ø§ÛŒÙˆ Ø­Ú©Ù… â€¢ Ù„Ø§ÛŒÙˆ Ø´Ù„Ù… Ø¯Ø± ØªÙˆÚ©Ø± / LIVE HOKM â€¢ LIVE SHELEM /
Ø­ÙƒÙ… Ù…Ø¨Ø§Ø´Ø± â€¢ Ø´Ù„Ù… Ù…Ø¨Ø§Ø´Ø± ÙÙŠ ØªÙˆÙƒØ±Â» wording from the three entry-screen logos.

The gold ribbon band stays (including its top/bottom highlight lines); only the
dark maroon lettering and its anti-aliased rim are removed:

  * the ribbon front band is located per column (bright gold run geometry),
  * the maroon lettering is found as dark pixels inside the band (the ribbon's
    own darker curl shading is far lighter and stays untouched), the mask is
    dilated by DILATE pixels to swallow the anti-aliased glyph rim,
  * the mask is refilled: first by a vertical linear interpolation between the
    nearest clean band rows above and below each run, then smoothed with a
    harmonic (Laplace) relaxation so the patch blends into the surrounding gold
    without stripes or a visible seam.

Run: python tools/clean_logo_ribbon.py [--preview]
"""
from __future__ import annotations

import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO_DIR = os.path.join(ROOT, "public", "assets", "ui-g")
LOGOS = ["g-logo.png", "g-logo-en.png", "g-logo-ar.png"]
PREVIEW_DIR = r"D:\shelem"

# ribbon band runs are searched in this y window (600 px tall logos)
SEARCH_TOP = 512
SEARCH_BOT = 598
MIN_RUN = 10
BAND_MIN_H = 56
BAND_MAX_H = 78
X_RANGE = (120, 640)
# the text never touches the highlight lines at the band edges: keep them
EDGE_KEEP = 4
TEXT_MAX_R = 135  # maroon glyph core: r < 135 and g < 55
TEXT_MAX_G = 55
DILATE = 4  # px, swallows the anti-aliased glyph rim
RELAX_ITERS = 2000


def gold_mask(arr: np.ndarray) -> np.ndarray:
    r, g, b, al = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    return (al > 128) & (r > 140) & (g > 90) & (r > g) & (g > b)


def band_bounds(gold: np.ndarray, w: int) -> tuple[np.ndarray, np.ndarray]:
    top = np.full(w, -1, dtype=int)
    bot = np.full(w, -1, dtype=int)
    for x in range(w):
        col = gold[:, x]
        t = -1
        y = SEARCH_TOP
        while y < SEARCH_BOT + 1:
            if col[y]:
                s = y
                while y < SEARCH_BOT + 1 and col[y]:
                    y += 1
                if y - s >= MIN_RUN:
                    t = s
                    break
            else:
                y += 1
        if t < 0:
            continue
        b = -1
        for yy in range(SEARCH_BOT, t - 1, -1):
            if col[yy]:
                b = yy
                break
        if b > 0 and BAND_MIN_H <= b - t <= BAND_MAX_H:
            top[x], bot[x] = t, b
    # fill gaps inside the ribbon x-range from the neighbouring valid columns
    x0, x1 = X_RANGE
    valid = [x for x in range(w) if top[x] >= 0]
    if valid:
        first, last = valid[0], valid[-1]
        for x in range(first, last + 1):
            if top[x] < 0:
                lo = next((v for v in valid if v < x), None)
                hi = next((v for v in valid if v > x), None)
                if lo is None and hi is None:
                    continue
                if lo is None:
                    top[x], bot[x] = top[hi], bot[hi]
                elif hi is None:
                    top[x], bot[x] = top[lo], bot[lo]
                else:
                    f = (x - lo) / (hi - lo)
                    top[x] = int(round(top[lo] + (top[hi] - top[lo]) * f))
                    bot[x] = int(round(bot[lo] + (bot[hi] - bot[lo]) * f))
    return top, bot


def dilate(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def clean_logo(path: str, preview: bool = False) -> tuple[int, int]:
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).astype(np.float32).copy()
    h, w = arr.shape[:2]
    gold = gold_mask(arr)
    top, bot = band_bounds(gold, w)
    r, g = arr[..., 0], arr[..., 1]
    alpha = arr[..., 3]

    # maroon glyph core inside the ribbon band
    core = np.zeros((h, w), dtype=bool)
    for x in range(X_RANGE[0], min(X_RANGE[1], w)):
        t, b = top[x], bot[x]
        if t < 0 or b - t < BAND_MIN_H:
            continue
        ys = np.arange(t + EDGE_KEEP, b - EDGE_KEEP + 1)
        if len(ys) < 10:
            continue
        seg_dark = (r[ys, x] < TEXT_MAX_R) & (g[ys, x] < TEXT_MAX_G)
        core[ys[seg_dark], x] = True

    # swallow the anti-aliased rim; keep the band edges and transparency intact
    mask = core.copy()
    for _ in range(DILATE):
        mask = dilate(mask)
    for x in range(X_RANGE[0], min(X_RANGE[1], w)):
        t, b = top[x], bot[x]
        if t < 0:
            continue
        mask[: t + EDGE_KEEP, x] = False
        mask[b - EDGE_KEEP + 1:, x] = False
    mask &= alpha > 200

    # initial fill: vertical linear interpolation between the nearest clean
    # rows of the same column (never anchored outside the band)
    for x in range(X_RANGE[0], min(X_RANGE[1], w)):
        t, b = top[x], bot[x]
        if t < 0:
            continue
        col = mask[:, x]
        if not col.any():
            continue
        band_rows = np.arange(t + EDGE_KEEP, b - EDGE_KEEP + 1)
        clean = band_rows[~col[band_rows]]
        if len(clean) == 0:
            continue
        for y in np.where(col)[0]:
            above = clean[clean < y]
            below = clean[clean > y]
            if len(above) and len(below):
                ya, yb = above[-1], below[0]
                f = (y - ya) / float(yb - ya)
                arr[y, x, :3] = arr[ya, x, :3] + (arr[yb, x, :3] - arr[ya, x, :3]) * f
            elif len(above):
                arr[y, x, :3] = arr[above[-1], x, :3]
            elif len(below):
                arr[y, x, :3] = arr[below[0], x, :3]
            arr[y, x, 3] = 255.0

    # harmonic relaxation: smooth solution between the untouched gold around
    # the lettering
    my, mx = np.where(mask)
    if len(my):
        for _ in range(RELAX_ITERS):
            up = arr[my - 1, mx, :3]
            dn = arr[my + 1, mx, :3]
            le = arr[my, mx - 1, :3]
            ri = arr[my, mx + 1, :3]
            arr[my, mx, :3] = (up + dn + le + ri) * 0.25
            arr[my, mx, 3] = 255.0

    res = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    res.save(path, "PNG", optimize=True)

    if preview:
        os.makedirs(PREVIEW_DIR, exist_ok=True)
        crop = res.crop((80, 440, w - 60, 600))
        bg = Image.new("RGBA", crop.size, (6, 40, 30, 255))
        bg.alpha_composite(crop)
        bg.save(os.path.join(PREVIEW_DIR, "clean-" + os.path.basename(path)))
        mid = res.crop((280, 505, 500, 600))
        bgm = Image.new("RGBA", mid.size, (6, 40, 30, 255))
        bgm.alpha_composite(mid)
        bgm.resize((bgm.width * 3, bgm.height * 3), Image.LANCZOS).save(
            os.path.join(PREVIEW_DIR, "clean-zoom-" + os.path.basename(path))
        )
    return int(mask.sum()), w


def main() -> None:
    preview = "--preview" in sys.argv
    for name in LOGOS:
        path = os.path.join(LOGO_DIR, name)
        n, w = clean_logo(path, preview)
        print(f"{name}: erased {n} px, width {w}, size {os.path.getsize(path)} bytes")


if __name__ == "__main__":
    main()

