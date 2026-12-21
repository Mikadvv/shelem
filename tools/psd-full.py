# -*- coding: utf-8 -*-
"""Compose the whole PSD (all visible layers, bottom->top) and render selected layers."""
import os
import sys
import numpy as np
from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
SCR = r"D:\shelem\docs\screens"
psd = PSDImage.open(PSD)
print("canvas %dx%d  layers %d" % (psd.width, psd.height, len(list(psd))))


def over(dst, src):
    """alpha-over src onto dst, both straight RGBA float 0..1"""
    sa = src[..., 3:4]
    da = dst[..., 3:4]
    oa = sa + da * (1 - sa)
    with np.errstate(invalid="ignore", divide="ignore"):
        rgb = (src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.where(oa == 0, 1, oa)
    return np.dstack([rgb, oa])


CANVAS = (0, 0, psd.width, psd.height)


def layer_rgba(lay):
    """layer.composite() is the only reliable extraction (layer.numpy() returns
    white RGB for these layers)."""
    im = lay.composite(viewport=CANVAS)
    return np.array(im.convert("RGBA"), np.float32) / 255.0


def checker(h, w):
    yy, xx = np.mgrid[0:h, 0:w]
    ck = (((yy // 12) + (xx // 12)) % 2).astype(np.float32)
    g = 0.2 + 0.14 * ck
    return np.dstack([g, g, g])


def show(arr, path, scale):
    bg = checker(arr.shape[0], arr.shape[1])
    al = arr[..., 3:4]
    out = np.dstack([arr[..., :3] * al + bg * (1 - al), np.ones(arr[..., :1].shape)])
    im = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), "RGBA").convert("RGB")
    im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.save(path, optimize=True)
    print("  ->", path, im.size, os.path.getsize(path), "B")


acc = np.zeros((psd.height, psd.width, 4), np.float32)
for i, lay in enumerate(psd):
    if not lay.visible:
        continue
    acc = over(acc, layer_rgba(lay))
show(acc, os.path.join(SCR, "psd-full-055.png"), 0.55)

want = [int(x) for x in sys.argv[1:]]
for i in want:
    lay = list(psd)[i]
    a = layer_rgba(lay)
    print("layer idx %d name=%s" % (i, lay.name))
    show(a, os.path.join(SCR, "layer-idx%d.png" % i), 0.55)
    m = a[..., 3] > 0.02
    ys, xs = np.where(m)
    print("   ink y %d..%d x %d..%d (%dx%d)" % (ys.min(), ys.max(), xs.min(), xs.max(),
                                                 xs.max() - xs.min() + 1, ys.max() - ys.min() + 1))
