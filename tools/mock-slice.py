#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Measure a design sheet and cut keyed pieces out of it.

    # where does content actually sit on the sheet?
    python tools/mock-slice.py bands --sheet ui/mock-gate.jpg [--thr 22]

    # cut a piece, with the sheet's dark ground keyed out to alpha
    python tools/mock-slice.py cut --sheet ui/mock-gate.jpg \
        --rect 0,0,756,1344 --key --lo 46 --hi 96 --out ui/p-gate-frame.png

    # cut the border ring only (alpha 0 further than --ring px from an edge)
    python tools/mock-slice.py ring --sheet ui/mock-gate.jpg --ring 52 --out ui/p-gate-frame.png

`bands` exists because a design sheet is a JPEG where the damask ground touches
every row, so a naive "row differs from the ground" test reports one tall band.
Here the ground is keyed first (luma ramp + chroma), so the bands you get back
are the real elements, in sheet order, with their y/H and x/W fractions — the
numbers that go straight into `calc(var(--g) * f)`.

`cut`/`ring` write RGBA PNGs: the colour stays exactly the sheet's, and alpha
carries "is this pixel the artwork or the ground". A soft ramp (--lo..--hi) keeps
anti-aliased gold edges instead of stamping them out.
"""
import argparse
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import numpy as np
from PIL import Image


def luma(a):
    return a[:, :, 0] * 0.299 + a[:, :, 1] * 0.587 + a[:, :, 2] * 0.114


def chroma(a):
    mx = a.max(axis=2).astype(np.float32)
    mn = a.min(axis=2).astype(np.float32)
    return mx - mn


def hexs(rgb):
    return "#%02x%02x%02x" % tuple(int(v) for v in rgb)


def band_report(path, thr):
    src = Image.open(path).convert("RGB")
    W, H = src.size
    a = np.asarray(src).astype(np.float32)
    ring = 12
    border = np.concatenate([a[:ring].reshape(-1, 3), a[-ring:].reshape(-1, 3),
                             a[:, :ring].reshape(-1, 3), a[:, -ring:].reshape(-1, 3)])
    ground = np.median(border, axis=0)
    gl = float(ground @ np.array([0.299, 0.587, 0.114]))
    # the sheet's damask ground is teal, so "is it chroma" and "is it dark" both
    # fail: the ground itself is saturated and the pattern moves its luma by ~20.
    # Distance from the ground colour separates them cleanly (pattern < 36,
    # artwork > 60).
    dist = np.sqrt(((a - ground) ** 2).sum(axis=2))
    mask = (dist > thr).astype(np.float32)
    print("sheet     %s  %dx%d  aspect %.4f" % (path, W, H, W / H))
    print("ground    %s  luma %.1f" % (hexs(ground), gl))

    frac = mask[:, int(0.08 * W):int(0.92 * W)].mean(axis=1)
    hot = frac > 0.02
    bands, y = [], 0
    while y < H:
        if hot[y]:
            y0 = y
            while y < H and hot[y]:
                y += 1
            bands.append((y0, y - 1))
        y += 1
    merged = []
    for b in bands:
        if merged and b[0] - merged[-1][1] <= 4:
            merged[-1] = (merged[-1][0], b[1])
        else:
            merged.append(b)
    print("%d band(s)" % len(merged))
    for (y0, y1) in merged:
        sub = a[y0:y1 + 1]
        m = mask[y0:y1 + 1] > 0
        xs = np.nonzero(m.any(axis=0))[0]
        x0, x1 = (int(xs[0]), int(xs[-1]) + 1) if len(xs) else (0, W)
        px = sub[m]
        q = (px // 32).astype(np.int32)
        key = q[:, 0] * 400 + q[:, 1] * 20 + q[:, 2]
        uniq, cnt = np.unique(key, return_counts=True)
        top = np.argsort(-cnt)[:3]
        cols = "  ".join("%s %4.1f%%" % (hexs(px[key == uniq[i]].mean(axis=0)),
                                         100.0 * cnt[i] / len(px)) for i in top)
        print("  y %4d-%-4d  y/H %.3f-%.3f  h/H %.3f  x %4d-%-4d  x/W %.3f-%.3f  | %s"
              % (y0, y1, y0 / H, (y1 + 1) / H, (y1 - y0 + 1) / H, x0, x1, x0 / W,
                 x1 / W, cols))


def keyed_rgba(a, lo, hi, rb=26):
    """alpha = how far a pixel is from the sheet's 'dark flat ground'."""
    gl = luma(a)
    ch = chroma(a)
    t = (gl - lo) / max(1e-6, (hi - lo))
    t = np.clip(t, 0.0, 1.0)
    colour = (ch > rb) & (gl > lo)          # a saturated pixel is artwork even if dim
    alpha = np.where(colour, np.maximum(t, np.clip((gl - lo) / 22.0, 0, 1)), t)
    return alpha


def cut(sheet, box, out, do_key, lo, hi, rb):
    src = Image.open(sheet).convert("RGB")
    W, H = src.size
    x0, y0, x1, y1 = box
    a = np.asarray(src).astype(np.float32)[y0:y1, x0:x1]
    if do_key:
        alpha = keyed_rgba(a, lo, hi, rb)
    else:
        alpha = np.ones(a.shape[:2], np.float32)
    rgba = np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    Image.fromarray(rgba, "RGBA").save(out)
    print("cut %s  box %s  %dx%d  alpha mean %.3f" %
          (out, box, x1 - x0, y1 - y0, float(alpha.mean())))
    print("   page fractions  x %.4f-%.4f  y %.4f-%.4f  w/W %.4f  h/H %.4f" %
          (x0 / W, x1 / W, y0 / H, y1 / H, (x1 - x0) / W, (y1 - y0) / H))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)

    b = sub.add_parser("bands")
    b.add_argument("--sheet", required=True)
    b.add_argument("--thr", type=float, default=48)

    for name in ("cut", "ring"):
        p = sub.add_parser(name)
        p.add_argument("--sheet", required=True)
        p.add_argument("--out", required=True)
        p.add_argument("--lo", type=float, default=46)
        p.add_argument("--hi", type=float, default=96)
        p.add_argument("--rb", type=float, default=26)
        p.add_argument("--key", action="store_true", default=True)
        p.add_argument("--keep-ground", dest="key", action="store_false")
        p.add_argument("--rect", default=None)
        p.add_argument("--ring", type=int, default=52)
        p.add_argument("--fade", type=int, default=10)

    a = ap.parse_args()
    if a.cmd == "bands":
        band_report(a.sheet, a.thr)
        return 0

    src = Image.open(a.sheet).convert("RGB")
    W, H = src.size
    if a.rect:
        x0, y0, x1, y1 = (int(float(v)) for v in a.rect.split(","))
    else:
        x0, y0, x1, y1 = 0, 0, W, H
    arr = np.asarray(src).astype(np.float32)[y0:y1, x0:x1]
    if a.key:
        alpha = keyed_rgba(arr, a.lo, a.hi, a.rb)
    else:
        alpha = np.ones(arr.shape[:2], np.float32)
    if a.cmd == "ring":
        hh, ww = alpha.shape
        yy = np.arange(hh)[:, None]
        xx = np.arange(ww)[None, :]
        d = np.minimum(np.minimum(yy, hh - 1 - yy), np.minimum(xx, ww - 1 - xx))
        ramp = np.clip((a.ring - d) / float(max(1, a.fade)), 0, 1)
        alpha = alpha * ramp
    rgba = np.dstack([arr.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    Image.fromarray(rgba, "RGBA").save(a.out)
    print("wrote %s  %dx%d  alpha mean %.3f  covered %.1f%%" %
          (a.out, x1 - x0, y1 - y0, float(alpha.mean()), 100.0 * float((alpha > .3).mean())))
    print("   page fractions  x %.4f-%.4f  y %.4f-%.4f" % (x0 / W, x1 / W, y0 / H, y1 / H))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
