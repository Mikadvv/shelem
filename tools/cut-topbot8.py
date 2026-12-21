import os
import numpy as np
from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
OUT = r"D:\shelem\.psd-new"

sh = Image.open(SHEET).convert("RGB")
a = np.asarray(sh).astype(np.int16)
H, W = a.shape[:2]
mx = a.max(axis=2); mn = a.min(axis=2)
sat = mx - mn
ink = (sat > 30) & (mx > 45)

def dilate(m, n=1):
    out = m.copy()
    for _ in range(n):
        p = np.pad(out, 1, constant_values=False)
        out = (p[:-2, :-2] | p[:-2, 1:-1] | p[:-2, 2:] |
               p[1:-1, :-2] | p[1:-1, 1:-1] | p[1:-1, 2:] |
               p[2:, :-2] | p[2:, 1:-1] | p[2:, 2:])
    return out

def fill_holes(m):
    # background = pixels connected to the window border through False
    inv = ~m
    seed = np.zeros_like(inv)
    seed[0, :] = inv[0, :]; seed[-1, :] = inv[-1, :]
    seed[:, 0] = inv[:, 0]; seed[:, -1] = inv[:, -1]
    bg = seed.copy()
    while True:
        nbg = dilate(bg) & inv
        if nbg.sum() == bg.sum():
            break
        bg = nbg
    return ~bg

def piece(x0, y0, x1, y1, name, grow=1, min_run=4):
    win = ink[y0:y1, x0:x1]
    m = dilate(win, 2)
    # denoise: keep rows/cols with enough ink
    rows = m.sum(axis=1) >= min_run
    cols = m.sum(axis=0) >= min_run
    m = m & rows[:, None] & cols[None, :]
    m = fill_holes(m)
    if m.sum() == 0:
        print(f"  {name}: EMPTY"); return None
    ys, xs = np.where(m)
    bx0, bx1 = int(xs.min()), int(xs.max())
    by0, by1 = int(ys.min()), int(ys.max())
    al = dilate(m, grow)[by0:by1 + 1, bx0:bx1 + 1]
    rgba = np.zeros((by1 - by0 + 1, bx1 - bx0 + 1, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.asarray(sh)[y0 + by0:y0 + by1 + 1, x0 + bx0:x0 + bx1 + 1]
    rgba[:, :, 3] = al.astype(np.uint8) * 255
    im = Image.fromarray(rgba, "RGBA")
    im.save(os.path.join(OUT, f"cut-{name}.png"))
    print(f"  {name:14s} sheet x {x0+bx0}..{x0+bx1} y {y0+by0}..{y0+by1}  "
          f"({im.width}x{im.height})  l {(x0+bx0)/W:.4f} t {(y0+by0)/H:.4f} "
          f"w {im.width/W:.4f} h {im.height/H:.4f}")
    return im

print("== top band cuts ==")
cuts = {}
cuts["medal"] = piece(0, 0, 170, 175, "h-medal")
cuts["coin"]  = piece(320, 0, 700, 74, "h-bar-coin")
cuts["teth"]  = piece(320, 74, 700, 150, "h-bar-teth")
cuts["gear"]  = piece(596, 0, 682, 96, "h-ic-gear")
cuts["menu"]  = piece(682, 0, 756, 96, "h-ic-menu")
cuts["bell"]  = piece(660, 96, 756, 180, "h-ic-bell")

print("== bottom row cuts ==")
for i, (bx0, bx1) in enumerate([(0, 151), (151, 302), (302, 454), (454, 605), (605, 756)]):
    cuts[f"nav{i+1}"] = piece(bx0, 1180, bx1, 1344, f"h-nav-{i+1}")

# contact sheet of the cuts on a grey ground at 2x
tiles = [(k, v) for k, v in cuts.items() if v is not None]
Wt = max(v.width for _, v in tiles) * 2 + 20
Ht = sum(v.height for _, v in tiles) * 2 + 12 * len(tiles)
canvas = Image.new("RGB", (Wt, Ht), (110, 110, 110))
y = 0
for k, v in tiles:
    v2 = v.resize((v.width * 2, v.height * 2), Image.NEAREST)
    canvas.paste(v2, (10, y), v2)
    y += v2.height + 12
p = os.path.join(OUT, "cut-topbot-2x.png")
canvas.save(p)
print("wrote", p, canvas.size)
