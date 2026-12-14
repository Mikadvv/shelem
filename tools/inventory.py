# -*- coding: utf-8 -*-
"""Vectorised connected-component inventory of the reference UI-kit sheets.

Flood-labels non-transparent artwork (alpha is the sheet's transparency, so this
is exact), prints each blob's box, size and dominant colours, and draws numbered
boxes on a copy for visual verification. Writes JSON box lists next to it.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\docs\screens"

TARGETS = [
    ("hero", "Gemini_Generated_Image_h6r5tah6r5tah6r5.png"),
    ("kit1", "Gemini_Generated_Image_h6r5tah6r5tah6r5 (1).png"),
    ("kit2", "Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png"),
    ("card", "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png"),
    ("mdln", "Gemini_Generated_Image_wazzlvwazzlvwazz.png"),
    ("felt", "Gemini_Generated_Image_gwfkc7gwfkc7gwfk.jpeg"),
]


class UF:
    def __init__(self, n):
        self.p = list(range(n))

    def find(self, a):
        p = self.p
        while p[a] != a:
            p[a] = p[p[a]]
            a = p[a]
        return a

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[rb] = ra


def components(mask, min_area=150):
    """8-connected union-find labelling of a boolean mask."""
    h, w = mask.shape
    idx = -np.ones((h, w), dtype=np.int32)
    ys, xs = np.nonzero(mask)
    n = int(ys.size)
    if n == 0:
        return []
    idx[ys, xs] = np.arange(n, dtype=np.int32)
    uf = UF(n)

    def link(dy, dx):
        y2 = ys + dy
        x2 = xs + dx
        ok = (y2 >= 0) & (y2 < h) & (x2 >= 0) & (x2 < w)
        a = idx[ys[ok], xs[ok]]
        b = idx[y2[ok], x2[ok]]
        good = b >= 0
        for u, v in zip(a[good].tolist(), b[good].tolist()):
            uf.union(u, v)

    for off in ((0, 1), (1, 0), (1, 1), (1, -1)):
        link(*off)

    roots = np.array([uf.find(i) for i in range(n)], dtype=np.int64)
    _, inv = np.unique(roots, return_inverse=True)
    cnt = np.bincount(inv)
    boxes = []
    for k in np.nonzero(cnt >= min_area)[0]:
        sel = inv == k
        boxes.append([int(xs[sel].min()), int(ys[sel].min()),
                      int(xs[sel].max()), int(ys[sel].max()), int(cnt[k])])
    return boxes


def merge(boxes, gap=8):
    changed = True
    out = [list(b) for b in boxes]
    while changed:
        changed = False
        res = []
        while out:
            a = out.pop()
            hit = False
            for b in res:
                if not (a[0] > b[2] + gap or a[2] < b[0] - gap or
                        a[1] > b[3] + gap or a[3] < b[1] - gap):
                    b[0] = min(b[0], a[0]); b[1] = min(b[1], a[1])
                    b[2] = max(b[2], a[2]); b[3] = max(b[3], a[3])
                    b[4] += a[4]
                    hit = True; changed = True
                    break
            if not hit:
                res.append(a)
        out = res
    return out


def classify(arr, b):
    x0, y0, x1, y1, _ = b
    crop = arr[y0:y1 + 1, x0:x1 + 1, :3].reshape(-1, 3)
    r, g, bl = crop[:, 0], crop[:, 1], crop[:, 2]
    return {"w": x1 - x0 + 1, "h": y1 - y0 + 1,
            "gold": round(float(np.mean((r > 150) & (g > 110) & (bl < 150) & (r > bl + 30))), 2),
            "grn": round(float(np.mean((g > r + 12) & (g > bl + 12))), 2),
            "blu": round(float(np.mean((bl > r + 25) & (bl > g + 15))), 2),
            "red": round(float(np.mean((r > 110) & (r > g + 45) & (r > bl + 45))), 2),
            "crm": round(float(np.mean((r > 215) & (g > 205) & (bl > 175))), 2)}


def load(sheet):
    im = Image.open(os.path.join(SRC, sheet)).convert("RGBA")
    arr = np.asarray(im, dtype=np.float32)
    mask = arr[:, :, 3] > 60
    mask[:2, :] = mask[-2:, :] = False
    mask[:, :2] = mask[:, -2:] = False
    return im, arr, mask


def run(name, sheet, min_area=400, gap=2):
    im, arr, mask = load(sheet)
    raw = components(mask, min_area)
    boxes = merge(raw, gap)
    boxes.sort(key=lambda b: (b[1] // 40, b[0]))
    print("=== %s %dx%d blobs=%d" % (name, im.width, im.height, len(boxes)))
    for i, b in enumerate(boxes, 1):
        print("%3d x %4d-%4d y %4d-%4d %s" % (i, b[0], b[2], b[1], b[3], json.dumps(classify(arr, b))))
    vis = im.convert("RGB").copy()
    d = ImageDraw.Draw(vis)
    for i, b in enumerate(boxes, 1):
        d.rectangle([b[0], b[1], b[2], b[3]], outline=(255, 255, 0), width=1)
        d.text((b[0] + 2, b[1] + 1), str(i), fill=(255, 80, 80))
    vis.save(os.path.join(OUT, "inv-%s.png" % name))
    json.dump([[int(v) for v in b[:5]] for b in boxes],
              open(os.path.join(OUT, "inv-%s.json" % name), "w", encoding="utf-8"))
    json.dump([[int(v) for v in b[:5]] for b in raw],
              open(os.path.join(OUT, "raw-%s.json" % name), "w", encoding="utf-8"))
    print("saved %s  (merged %d -> %d)" % (os.path.join(OUT, "inv-%s.png" % name), len(raw), len(boxes)))


if __name__ == "__main__":
    which = sys.argv[1:] or [t[0] for t in TARGETS]
    for nm, sheet in TARGETS:
        if nm in which:
            run(nm, sheet)
