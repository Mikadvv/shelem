# List every PSD layer whose box falls inside the info-card area (the score
# board), so the live text can be placed on the same rows the designer drew.
import json, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

P = r"D:\shelem\.psd-miz\layers.json"
L = json.load(open(P, encoding="utf-8"))["layers"]

CARD = (273, 11, 591, 155)   # the info card's own rect, canvas 864x1152


def box(l):
    b = l.get("psd_bbox")
    if isinstance(b, dict):
        return (b.get("left"), b.get("top"), b.get("right"), b.get("bottom"))
    if isinstance(b, list) and len(b) == 4:
        return tuple(b)
    return None


def hit(b, r):
    if not b:
        return False
    return not (b[2] <= r[0] or b[0] >= r[2] or b[3] <= r[1] or b[1] >= r[3])


rows = []
for l in L:
    b = box(l)
    if not hit(b, CARD):
        continue
    rows.append(l)

rows.sort(key=lambda l: box(l)[1])
print(f"{len(rows)} layers intersect the info card\n")
for l in rows:
    b = box(l)
    x = (b[0] - CARD[0]) / (CARD[2] - CARD[0]) * 100
    y = (b[1] - CARD[1]) / (CARD[3] - CARD[1]) * 100
    w = (b[2] - b[0]) / (CARD[2] - CARD[0]) * 100
    h = (b[3] - b[1]) / (CARD[3] - CARD[1]) * 100
    print(f"[{l['index']:>3}] vis={str(l['visible'])[:5]:5} {l.get('kind',''):8} "
          f"x={x:5.1f}% y={y:5.1f}% w={w:5.1f}% h={h:5.1f}%  {l.get('file')}  {l.get('name')!r}")
