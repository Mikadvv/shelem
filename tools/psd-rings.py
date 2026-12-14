"""Measure the camera rings off the owner's sheet.

The four camera rings in his PSD are the same ring, so measuring them all at
once both proves the geometry and gives the seat positions the CSS has to use.
The ring is hollow metal on a dark ground, so the mask is «bright and warm» and
the blobs are found with a small home-grown flood fill (no scipy needed).

Usage: python tools/psd-rings.py <in.psd>
"""
import sys

import numpy as np
from PIL import Image


def blobs(mask, minsize=400):
    """Label 8-connected blobs; returns a list of (size, xs, ys) for the big ones."""
    h, w = mask.shape
    lab = np.zeros((h, w), dtype=np.int32)
    out = []
    cur = 0
    for y0 in range(h):
        for x0 in range(w):
            if not mask[y0, x0] or lab[y0, x0]:
                continue
            cur += 1
            stack = [(y0, x0)]
            lab[y0, x0] = cur
            xs, ys = [], []
            while stack:
                y, x = stack.pop()
                xs.append(x)
                ys.append(y)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = cur
                            stack.append((yy, xx))
            if len(xs) > minsize:
                out.append((len(xs), xs, ys))
    return out


def measure(path, scale=2, floor=130, minsize=900):
    im = Image.open(path)
    small = im.convert("RGB").resize((im.width // scale, im.height // scale), Image.NEAREST)
    a = np.asarray(small, dtype=np.int16)
    h, w, _ = a.shape
    mask = a.mean(axis=2) > floor
    print(f"sheet {im.width}x{im.height}, measured at {w}x{h} (1:{scale}), mask pixels {int(mask.sum())}")
    found = sorted(blobs(mask, minsize), key=lambda b: -b[0])[:8]
    for rank, (size, xs, ys) in enumerate(found):
        xs, ys = np.array(xs) * scale, np.array(ys) * scale
        cx, cy = xs.mean(), ys.mean()
        rw = (xs.max() - xs.min() + 1) / 2
        rh = (ys.max() - ys.min() + 1) / 2
        area = (xs.max() - xs.min() + 1) * (ys.max() - ys.min() + 1)
        print(f"  #{rank + 1} px={size * scale * scale:7d} c=({cx:6.1f},{cy:6.1f}) rw={rw:6.1f} rh={rh:6.1f} "
              f"fill={(size * scale * scale) / area:.2f}  "
              f"cx={cx / im.width:.4f} cy={cy / im.height:.4f} rw/W={rw / im.width:.4f} rh/H={rh / im.height:.4f}")


if __name__ == "__main__":
    measure(sys.argv[1])
