"""Locate the owner's four camera frames by their pixels.

The layer rectangles in his sheet are padded, so the art inside them is not the
same size as the rectangle. This finds each frame by what makes it unique — a
large ring of bright metal — and reports the ring's own box, which is the
number the CSS needs.

Usage: python tools/ref-frames.py <sheet.png>
"""
import sys

import numpy as np
from PIL import Image


def blobs(mask, minsize=300):
    h, w = mask.shape
    lab = np.zeros((h, w), dtype=np.int32)
    out, cur = [], 0
    for y0 in range(h):
        row = mask[y0]
        for x0 in range(w):
            if not row[x0] or lab[y0, x0]:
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


def main(path, floor=150):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    a = np.asarray(im, dtype=np.int16)
    lum = a.mean(axis=2)
    # bright metal: bright and not green-dominant (the felt is green)
    metal = (lum > floor) & ((a[:, :, 2] - a[:, :, 1]) > -6)
    print(f"{path} {W}x{H} metal pixels {int(metal.sum())}")
    for rank, (size, xs, ys) in enumerate(sorted(blobs(metal), key=lambda b: -b[0])[:8]):
        xs, ys = np.array(xs), np.array(ys)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        print(f"  #{rank + 1} px={size:7d} box=({x0},{y0})-({x1},{y1}) {x1 - x0}x{y1 - y0} "
              f"c=({(x0 + x1) / 2:.1f},{(y0 + y1) / 2:.1f}) "
              f"w/W={(x1 - x0) / W:.4f} cx/W={(x0 + x1) / 2 / W:.4f} cy/H={(y0 + y1) / 2 / H:.4f}")


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 150)
