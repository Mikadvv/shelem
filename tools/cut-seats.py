"""Cut the table sheet's seat furniture as clean PNGs.

The rings in the owner's separated PSD are real layers with their own masks, so
they come out clean; the flattened sheet can only be guessed at. This exports
the four rings, the four name plates and the live badges.

Usage: python tools/cut-seats.py <in.psd> <outdir>
"""
import os
import sys

import numpy as np
from PIL import Image
from psd_tools import PSDImage


def rgba(L):
    a = np.asarray(L.numpy())
    if a.dtype.kind == "f":
        a = np.clip(a * 255.0 + 0.5, 0, 255).astype(np.uint8)
    if a.ndim == 2:
        a = np.dstack([a, a, a, np.full(a.shape, 255, np.uint8)])
    if a.shape[2] == 3:
        a = np.dstack([a, np.full(a.shape[:2], 255, np.uint8)])
    return a[:, :, :4]


def main(path, out):
    os.makedirs(out, exist_ok=True)
    psd = PSDImage.open(path)
    W, H = psd.size
    print(f"{os.path.basename(path)} {W}x{H}")
    flat = []

    def walk(node):
        for L in node:
            walk(L) if L.is_group() else flat.append(L)

    walk(psd)

    out_rows = []
    for i, L in enumerate(flat):
        x0, y0, x1, y1 = L.bbox
        w, h = x1 - x0, y1 - y0
        # the rings: his 184x187 layer, one per seat
        if 180 <= w <= 192 and 180 <= h <= 195:
            seat = ["bottom", "left", "right", "top"][len([r for r in out_rows if r[0] == "ring"])]
            f = os.path.join(out, f"ring-{seat}.png")
            Image.fromarray(rgba(L), "RGBA").save(f)
            out_rows.append(("ring", seat, i, (x0, y0, x1, y1), f))
            print(f"  ring-{seat:7s} [{i:3d}] ({x0},{y0})-({x1},{y1}) {w}x{h} "
                  f"cx/W={(x0 + x1) / 2 / W:.4f} cy/W={(y0 + y1) / 2 / W:.4f} w/W={w / W:.4f}")
        # the live badges: the small green discs
        elif 30 <= w <= 70 and 30 <= h <= 70:
            a = rgba(L)
            g = (a[:, :, 1].astype(int) - a[:, :, 0]) > 40
            if g.mean() > 0.25:
                f = os.path.join(out, f"badge-{i}.png")
                Image.fromarray(a, "RGBA").save(f)
                print(f"  badge    [{i:3d}] ({x0},{y0})-({x1},{y1}) {w}x{h} green={100 * g.mean():.0f}%")

    # the plates under the bottom and right rings, and the two halves of the left
    for i, L in enumerate(flat):
        x0, y0, x1, y1 = L.bbox
        w, h = x1 - x0, y1 - y0
        if 140 <= w <= 150 and 40 <= h <= 52:
            seat = "bottom" if (y0 + y1) / 2 / W > 0.7 else "right"
            f = os.path.join(out, f"plate-{seat}.png")
            Image.fromarray(rgba(L), "RGBA").save(f)
            print(f"  plate-{seat:7s} [{i:3d}] ({x0},{y0})-({x1},{y1}) {w}x{h} "
                  f"cx/W={(x0 + x1) / 2 / W:.4f} cy/W={(y0 + y1) / 2 / W:.4f}")
    print("done")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
