# -*- coding: utf-8 -*-
"""Edge-band detector: find horizontal/vertical runs of "gold frame" pixels.

Usage:
  python tools/edgeband.py <image> [--thresh-from R,G,B] [--thresh-to R,G,B]
Prints, per axis, the merged runs of rows/cols that contain >= 4% matching px.
"""
import sys
from PIL import Image
import numpy as np

def main():
    img = Image.open(sys.argv[1]).convert('RGB')
    a = np.asarray(img).astype(np.int16)
    args = sys.argv[2:]
    lo = np.array([150, 95, 25]); hi = np.array([255, 225, 160])
    for i, k in enumerate(args):
        if k == '--thresh-from':
            lo = np.array([int(v) for v in args[i + 1].split(',')])
        if k == '--thresh-to':
            hi = np.array([int(v) for v in args[i + 1].split(',')])
    m = np.all((a >= lo) & (a <= hi), axis=2)
    H, W = m.shape
    rows = m.sum(axis=1) / W
    cols = m.sum(axis=0) / H
    def runs(v, thr):
        out = []
        s = None
        for i, x in enumerate(v):
            hot = x >= thr
            if hot and s is None:
                s = i
            if not hot and s is not None:
                out.append((s, i - 1)); s = None
        if s is not None:
            out.append((s, len(v) - 1))
        return [r for r in out if r[1] - r[0] >= 1]
    print('IMG %dx%d  gold px %d (%.1f%%)' % (W, H, m.sum(), 100.0 * m.sum() / (W * H)))
    print('ROWS (y0,y1,h  y0/H,y1/H):')
    for r in runs(rows, 0.04):
        print('  %4d %4d %3d   %.4f %.4f' % (r[0], r[1], r[1] - r[0] + 1, r[0] / H, (r[1] + 1) / H))
    print('COLS (x0,x1,w  x0/W,x1/W):')
    for r in runs(cols, 0.04):
        print('  %4d %4d %3d   %.4f %.4f' % (r[0], r[1], r[1] - r[0] + 1, r[0] / W, (r[1] + 1) / W))

main()
