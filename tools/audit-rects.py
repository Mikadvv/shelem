# -*- coding: utf-8 -*-
"""Audit every rect declared in tools/cut-kit.py against the sheet's real blobs.

For each piece it re-runs the same connected-component logic and reports:
  CLIP  the blob that would be picked touches a rect edge -> the rect cuts the art
  MULTI other blobs of area>300 inside the rect (possible neighbour contamination)
  EMPTY no blob at all
Prints only the suspect rows plus a summary count.

Usage: python tools/audit-rects.py [name-substring ...]
"""
import importlib.util
import os
import sys
import numpy as np
from PIL import Image

SRC = r"D:\shelem\استایل جدید"
HERE = os.path.dirname(os.path.abspath(__file__))

spec = importlib.util.spec_from_file_location("cutkit", os.path.join(HERE, "cut-kit.py"))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

sys.path.insert(0, HERE)
from probe import components  # noqa: E402


def main():
    only = mod.PIECES
    args = list(sys.argv[1:])
    cache = {}
    bad = 0
    for s in only:
        name, key, x0, y0, x1, y1 = s[:6]
        mode = s[6] if len(s) > 6 else "c"
        if args and not any(a in name for a in args):
            continue
        if key not in cache:
            cache[key] = np.asarray(
                Image.open(os.path.join(SRC, mod.SHEETS[key])).convert("RGBA"), dtype=np.uint8)
        sheet = cache[key]
        H, W = sheet.shape[:2]
        cx0, cy0 = max(0, x0), max(0, y0)
        cx1, cy1 = min(W - 1, x1), min(H - 1, y1)
        sub = sheet[cy0:cy1 + 1, cx0:cx1 + 1, 3] > 60
        comps = components(sub, 60)
        flags = []
        if not comps:
            flags.append("EMPTY")
            print("%-18s %-5s %4d,%4d -> %4d,%4d  %-3s  EMPTY" % (name, key, x0, y0, x1, y1, mode))
            bad += 1
            continue
        mx, my = (cx0 + cx1) / 2.0, (cy0 + cy1) / 2.0
        big = [c for c in comps if c[4] > 300]
        if mode == "c":
            pick = min(comps, key=lambda c: (abs((c[0] + c[2]) / 2 - mx) + abs((c[1] + c[3]) / 2 - my)))
            gb = (cx0 + pick[0], cy0 + pick[1], cx0 + pick[2], cy0 + pick[3])
            if gb[0] <= cx0 or gb[1] <= cy0 or gb[2] >= cx1 or gb[3] >= cy1:
                flags.append("CLIP")
            others = [c for c in big if c is not pick]
        else:
            gb = (cx0, cy0, cx1, cy1)
            others = big
        if others:
            flags.append("MULTI")
        if flags:
            bad += 1
            print("%-18s %-5s %4d,%4d -> %4d,%4d  %-3s  %-9s picked=%s area=%d  others=%s" % (
                name, key, x0, y0, x1, y1, mode, ",".join(flags), gb, pick[4] if mode == "c" else -1,
                ["%d,%d->%d,%d a=%d" % (cx0 + c[0], cy0 + c[1], cx0 + c[2], cy0 + c[3], c[4])
                 for c in others][:4]))
    print("suspect pieces: %d" % bad)


if __name__ == "__main__":
    main()
