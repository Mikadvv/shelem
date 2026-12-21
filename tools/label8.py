import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
im = Image.open(SHEET).convert("RGB")
a = np.asarray(im).astype(np.int16)
H, W = a.shape[:2]
mx = a.max(axis=2); mn = a.min(axis=2)
ink = (mx - mn > 30) & (mx > 45)

def dilate(m, n=1):
    out = m
    for _ in range(n):
        p = np.pad(out, 1, constant_values=False)
        out = (p[:-2, :-2] | p[:-2, 1:-1] | p[:-2, 2:] |
               p[1:-1, :-2] | p[1:-1, 1:-1] | p[1:-1, 2:] |
               p[2:, :-2] | p[2:, 1:-1] | p[2:, 2:])
    return out

def label(m):
    h, w = m.shape
    lab = np.zeros((h, w), dtype=np.int32)
    parent = [0]
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    def union(x, y):
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[max(rx, ry)] = min(rx, ry)
    nxt = 1
    for y in range(h):
        row = m[y]
        for x in np.where(row)[0]:
            up = lab[y - 1, x] if y > 0 else 0
            lf = lab[y, x - 1] if x > 0 else 0
            ul = lab[y - 1, x - 1] if (y > 0 and x > 0) else 0
            ur = lab[y - 1, x + 1] if (y > 0 and x + 1 < w) else 0
            cand = [v for v in (up, lf, ul, ur) if v > 0]
            if not cand:
                lab[y, x] = nxt
                parent.append(nxt)
                nxt += 1
            else:
                mn_ = min(cand)
                lab[y, x] = mn_
                for v in cand:
                    union(mn_, v)
    roots = {}
    for y in range(h):
        for x in np.where(m[y])[0]:
            r = find(lab[y, x])
            lab[y, x] = r
            roots.setdefault(r, []).append((y, x))
    return lab, roots

def report(name, y0, y1, min_area=60):
    m = dilate(ink[y0:y1, :], 2)
    lab, roots = label(m)
    print(f"\n== {name} (y {y0}..{y1}) ==")
    items = []
    for r, pts in roots.items():
        if len(pts) < min_area:
            continue
        ys = [p[0] for p in pts]; xs = [p[1] for p in pts]
        items.append((min(xs), max(xs), min(ys) + y0, max(ys) + y0, len(pts)))
    items.sort()
    for (x0, x1, yy0, yy1, ar) in items:
        print(f"  x {x0:4d}..{x1:4d} ({x0/W:6.4f}..{x1/W:6.4f})  y {yy0:4d}..{yy1:4d} "
              f"(t {yy0/H:6.4f}..{yy1/H:6.4f})  w {x1-x0+1:4d} h {yy1-yy0+1:4d} area {ar}")

report("TOP", 0, 185)
report("BOTTOM", 1180, 1344)
