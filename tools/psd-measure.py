"""Measure a named set of layers in a PSD and report where their ink is.

A layer record's rectangle is where the layer's *canvas* sits; the ink inside it
is usually smaller, and for the name capsules it is the capsule only. This
reports both, plus the ink's position relative to its frame layer — which is the
form the CSS needs.

Usage: python tools/psd-measure.py <in.psd> <layer-index>...
"""
import sys

import numpy as np
from PIL import Image


def main(path, idxs):
    ps = Image.open(path)
    W, H = ps.size
    layers = ps.layers
    print(f"canvas {W}x{H}")
    for i in idxs:
        ps.seek(i + 1)                      # frame 0 is the composite
        info = ps.info
        box = info.get("bbox") or info.get("offset")
        im = ps.convert("RGBA")
        a = np.asarray(im.getchannel("A"))
        ink = a > 8
        if not ink.any():
            print(f"[{i}] {info.get('name')} rect={box} EMPTY")
            continue
        ys, xs = np.nonzero(ink)
        ix, iy, ix1, iy1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        lx, ly = box[0], box[1]
        fx, fy = ix + lx, iy + ly              # ink in canvas coordinates
        print(f"[{i}] {str(info.get('name'))[:26]:26s} rect=({lx},{ly},{box[2]},{box[3]}) "
              f"ink=({fx},{fy},{ix1 + lx},{iy1 + ly}) {ix1 - ix} x {iy1 - iy} "
              f"inkCentre=({(fx + ix1 + lx) / 2:.1f},{(fy + iy1 + ly) / 2:.1f}) "
              f"cov={100 * ink.mean():.1f}%")


if __name__ == "__main__":
    main(sys.argv[1], [int(x) for x in sys.argv[2:]])
