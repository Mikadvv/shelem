"""Measure the table sheet's four camera frames and name capsules.

frame.png (the seat art the app paints) was cut from this sheet, so every seat
position and every plate offset in the CSS has to come from here. psd-tools
enumerates layers bottom-up, and this file's four frame layers are the only ones
with a 184x187 square, so the frames are found by their rectangle and their
capsules by sitting just under them — never by a guessed index.

Prints, per seat: the frame's page rectangle, its centre and size as a fraction
of the sheet's width, and the capsule's offset inside the frame.

Usage: python tools/psd-frames.py <in.psd>
"""
import sys

import numpy as np
from psd_tools import PSDImage

SEATS = ["bottom", "left", "right", "top"]


def array(L):
    arr = np.asarray(L.numpy())
    if arr.dtype.kind == "f":
        arr = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
    if arr.ndim == 2:
        arr = np.dstack([arr, np.full(arr.shape, 255, np.uint8)])
    if arr.shape[2] == 3:
        arr = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
    return arr


def ink(L):
    a = array(L)[:, :, 3]
    ys, xs = np.nonzero(a > 8)
    if len(xs) == 0:
        return None
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x, y = L.bbox[0], L.bbox[1]
    return {"name": L.name, "page": (x + x0, y + y0, x + x1, y + y1),
            "w": x1 - x0, "h": y1 - y0}


def main(path):
    psd = PSDImage.open(path)
    W, H = psd.size
    flat = []

    def walk(node):
        for L in node:
            walk(L) if L.is_group() else flat.append(L)

    walk(psd)
    print(f"canvas {W}x{H}, layers {len(flat)}")

    frames = []
    for i, L in enumerate(flat):
        x0, y0, x1, y1 = L.bbox
        if 180 <= x1 - x0 <= 190 and 180 <= y1 - y0 <= 195:
            m = ink(L)
            if m:
                frames.append((i, L.bbox, m))
    print(f"squares of the frame size found: {[(i, b) for i, b, _ in frames]}")

    caps = []
    for fi, bbox, m in frames:
        # the capsule is the nearest non-square layer whose ink starts inside
        # the frame's own rectangle, below its middle
        best = None
        for j, L in enumerate(flat):
            if j == fi:
                continue
            x0, y0, x1, y1 = L.bbox
            if not (bbox[0] - 20 <= x0 and x1 <= bbox[2] + 20):
                continue
            if not (bbox[1] <= y0 <= bbox[3]):
                continue
            if (x1 - x0) > 1.4 * (bbox[2] - bbox[0]):
                continue
            mm = ink(L)
            if not mm:
                continue
            if best is None or (x1 - x0) > (best[2]["w"]):
                best = (j, L.bbox, mm)
        caps.append(best)

    print("-- frames")
    for seat, (i, bbox, m) in zip(SEATS, frames):
        print(f"  {seat:7s} [{i:3d}] {m['name'][:18]:18s} page={m['page']} {m['w']}x{m['h']} "
              f"cx/W={(m['page'][0] + m['page'][2]) / 2 / W:.4f} "
              f"cy/W={(m['page'][1] + m['page'][3]) / 2 / W:.4f} "
              f"w/W={m['w'] / W:.4f} h/W={m['h'] / W:.4f}")
    print("-- capsules, as a fraction of the frame they hang under")
    for seat, (i, bbox, m), c in zip(SEATS, frames, caps):
        if not c:
            print(f"  {seat:7s} none found")
            continue
        j, cbox, cm = c
        print(f"  {seat:7s} [{j:3d}] {cm['name'][:18]:18s} page={cm['page']} {cm['w']}x{cm['h']} "
              f"left={100 * (cm['page'][0] - m['page'][0]) / m['w']:6.1f}% "
              f"top={100 * (cm['page'][1] - m['page'][1]) / m['h']:6.1f}% "
              f"w={100 * cm['w'] / m['w']:5.1f}% h={100 * cm['h'] / m['h']:5.1f}%")


if __name__ == "__main__":
    main(sys.argv[1])
