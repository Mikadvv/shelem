"""Rebuild the gate from the exported ui-g cuts and diff it against the PSD's
own composite, to prove the cuts (and their canvas positions) are faithful.

Reports per-layer alpha stats, the mean/max absolute pixel difference over the
whole canvas, and writes `truth.png`, `mine.png` and `truth-vs-mine.png`.

Run:  python tools/gate-verify.py
"""
import os

import numpy as np
import psd_tools
from PIL import Image

PSD = r"D:\shelem\استایل جدید\seprated items - Copy.psd"
UI = r"D:\shelem\backend\cmd\play\web\assets\ui-g"
OUT = r"D:\shelem\.psd-new"

# name -> (canvas x, canvas y), straight from the PSD's own layer rects
PIECES = [
    ("psd-bg.png", 0, 0),
    ("g-frame.png", 108, 0),
    ("g-cast.png", 156, 511),
    ("g-panel.png", 186, 711),
    ("g-logo.png", 180, 112),
]


def main():
    psd = psd_tools.PSDImage.open(PSD)
    W, H = psd.width, psd.height
    truth = np.asarray(psd.composite().convert("RGB")).astype(np.int16)

    mine = np.zeros((H, W, 4), np.float64)
    for name, x, y in PIECES:
        im = np.asarray(Image.open(os.path.join(UI, name)).convert("RGBA")).astype(np.float64)
        h, w = im.shape[:2]
        print("%-12s %dx%d at %d,%d  alpha>0 %.3f" % (name, w, h, x, y, (im[..., 3] > 0).mean()))
        canvas = np.zeros((H, W, 4), np.float64)
        canvas[y:y + h, x:x + w] = im / 255.0
        # src-over: the piece's own alpha is the coverage, so a partly transparent
        # pixel blends with what is already there rather than replacing it
        src_a = canvas[..., 3:4]
        mine[..., :3] = canvas[..., :3] * src_a + mine[..., :3] * (1 - src_a)
        mine[..., 3:4] = src_a + mine[..., 3:4] * (1 - src_a)

    got = np.clip((mine[..., :3] * 255).round(), 0, 255).astype(np.int16)
    d = np.abs(got - truth)
    print("mean abs diff %.4f   max %d   px>8: %d (%.4f%%)"
          % (d.mean(), d.max(), (d.max(2) > 8).sum(), 100.0 * (d.max(2) > 8).mean()))

    ys, xs = np.nonzero(d.max(2) > 8)
    if xs.size:
        print("worst region x%d-%d y%d-%d" % (xs.min(), xs.max(), ys.min(), ys.max()))
        # where are the worst pixels concentrated, row bands?
        hist = np.bincount(ys // 64, minlength=H // 64 + 1)
        print("bad px per 64-row band:", hist.tolist())

    Image.fromarray(truth.astype(np.uint8)).save(os.path.join(OUT, "truth.png"))
    Image.fromarray(got.astype(np.uint8)).save(os.path.join(OUT, "mine.png"))
    sheet = Image.new("RGB", (W * 2 + 12, H), (255, 0, 255))
    sheet.paste(Image.fromarray(truth.astype(np.uint8)), (0, 0))
    sheet.paste(Image.fromarray(got.astype(np.uint8)), (W + 12, 0))
    sheet.save(os.path.join(OUT, "truth-vs-mine.png"))
    print("wrote truth.png / mine.png / truth-vs-mine.png")


if __name__ == "__main__":
    main()
