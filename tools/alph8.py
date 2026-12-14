import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
im = Image.open(SHEET).convert("RGBA")
a = np.asarray(im)
al = a[:, :, 3]
print("size", im.size, "alpha min/max", al.min(), al.max(),
      "transparent frac", float((al == 0).mean()), "opaque frac", float((al == 255).mean()))
H, W = al.shape
m = al > 8
print("ink frac", float(m.mean()))

def dilate(mm, n=1):
    out = mm
    for _ in range(n):
        p = np.pad(out, 1, constant_values=False)
        out = (p[:-2, :-2] | p[:-2, 1:-1] | p[:-2, 2:] |
               p[1:-1, :-2] | p[1:-1, 1:-1] | p[1:-1, 2:] |
               p[2:, :-2] | p[2:, 1:-1] | p[2:, 2:])
    return out

def label(mm):
    h, w = mm.shape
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
        for x in np.where(mm[y])[0]:
            cand = []
            if y > 0:
                if lab[y - 1, x]:
                    cand.append(lab[y - 1, x])
                if x > 0 and lab[y - 1, x - 1]:
                    cand.append(lab[y - 1, x - 1])
                if x + 1 < w and lab[y - 1, x + 1]:
                    cand.append(lab[y - 1, x + 1])
            if x > 0 and lab[y, x - 1]:
                cand.append(lab[y, x - 1])
            if not cand:
                lab[y, x] = nxt
                parent.append(nxt)
                nxt += 1
            else:
                v = min(cand)
                lab[y, x] = v
                for c in cand:
                    union(v, c)
    groups = {}
    for y in range(h):
        for x in np.where(mm[y])[0]:
            r = find(lab[y, x])
            g = groups.setdefault(r, [0, 10**9, -1, 10**9, -1])
            g[0] += 1
            g[1] = min(g[1], x); g[2] = max(g[2], x)
            g[3] = min(g[3], y); g[4] = max(g[4], y)
    return groups

# group only within horizontal bands to keep it fast
for band, (y0, y1) in [("TOP", (0, 200)), ("BOTTOM", (1180, 1344)), ("MID", (200, 1180))]:
    sub = m[y0:y1, :]
    if band == "MID":
        continue
    groups = label(sub)
    print(f"\n== {band} bands y {y0}..{y1} ==")
    items = sorted(groups.values(), key=lambda g: g[1])
    for g in items:
        if g[0] < 40:
            continue
        print(f"  x {g[1]:4d}..{g[2]:4d} ({g[1]/W:6.4f}..{g[2]/W:6.4f})  y {g[3]+y0:4d}..{g[4]+y0:4d} "
              f"(t {(g[3]+y0)/H:6.4f}..{(g[4]+y0)/H:6.4f})  {g[2]-g[1]+1}x{g[4]-g[3]+1} px {g[0]}")
