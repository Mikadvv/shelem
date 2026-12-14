import sys
from PIL import Image

p = sys.argv[1]
im = Image.open(p).convert("RGB")
W, H = im.size
px = im.load()
print("file", W, H, "aspect", round(W / H, 3), "css-aspect 430/932 =", round(430 / 932, 3))

# row profile: mean brightness + "is row fully near-black"
rows = []
for y in range(H):
    s = 0
    dark = 0
    for x in range(0, W, 8):
        r, g, b = px[x, y]
        v = (r + g + b) / 3
        s += v
        if v < 12:
            dark += 1
    n = len(range(0, W, 8))
    rows.append((s / n, dark / n))

last_content = max((y for y, (m, d) in enumerate(rows) if d < 0.9), default=-1)
print("last non-black row:", last_content, "of", H, "=", round(100 * last_content / H, 1), "%")

def bbox(pred, y0=0, y1=None):
    y1 = H if y1 is None else y1
    xs, ys = [], []
    for y in range(y0, y1, 2):
        for x in range(0, W, 2):
            if pred(*px[x, y]):
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    return [min(xs), min(ys), max(xs), max(ys)]

# bright cream (the cards / chat bar) : high everything
print("cream bbox:", bbox(lambda r, g, b: r > 225 and g > 218 and b > 200))
# saturated red (the heart cards)
print("red bbox:", bbox(lambda r, g, b: r > 150 and g < 90 and b < 90))
# mid bands: print brightness every 1/40th
print("row means:", [int(rows[int(H * i / 20)][0]) for i in range(20)])
