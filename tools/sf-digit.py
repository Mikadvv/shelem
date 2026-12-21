"""Locate the trick-count digit's ink inside the star badge of his frame.png.

The star badge overlaps the frame ring, and the ring is bright gold too, so the
star cannot be found by colour: instead the digit is found directly, as a small
dark component floating inside the badge — the same signature the eraser used in
frame-assets.py (area < 300, inset > 12 from the badge box).
"""
import numpy as np
from PIL import Image
from collections import deque

FRAME = r"D:\shelem\استایل جدید\frame.png"
a = np.asarray(Image.open(FRAME).convert("RGB")).astype(np.int16)

# canvas anchor per variant: the assets were cut so the ring sits at 8/48 in the
# canvas, and the ring box in frame.png is (275,569,673,967) gold, (832,570,1230,967)
# silver — so the canvas origin is ring_topleft - (8,48).
ANCHOR = {"gold": (267.0, 521.0), "silver": (823.5, 522.0)}
CANVAS = (415.0, 463.0)
BADGE = {"gold": (357, 923, 428, 991), "silver": (923, 920, 993, 986)}


def comps(mask):
    seen = np.zeros(mask.shape, bool)
    H, W = mask.shape
    out = []
    for yy in range(H):
        for xx in range(W):
            if mask[yy, xx] and not seen[yy, xx]:
                q = deque([(yy, xx)])
                seen[yy, xx] = True
                px = []
                while q:
                    cy, cx = q.popleft()
                    px.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
                out.append(px)
    return out


for variant, (x0, y0, x1, y1) in BADGE.items():
    sub = a[y0:y1, x0:x1]
    R, G, B = sub[..., 0], sub[..., 1], sub[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    dark = lum < 150
    rep = []
    for px in sorted(comps(dark), key=len):
        ys = np.array([p[0] for p in px])
        xs = np.array([p[1] for p in px])
        area = len(px)
        if area > 400:
            continue
        bx = (x0 + xs.min(), y0 + ys.min(), x0 + xs.max(), y0 + ys.max())
        inset = min(xs.min(), ys.min(), (x1 - x0 - 1) - xs.max(), (y1 - y0 - 1) - ys.max())
        col = np.median(sub[ys, xs], axis=0)
        rep.append((area, inset, bx, col, np.median(lum[ys, xs])))
    print(f"--- {variant} badge {BADGE[variant]}")
    for area, inset, bx, col, ml in rep:
        print(f"   area={area:4d} inset={inset:3d} box={bx} size={bx[2]-bx[0]+1}x{bx[3]-bx[1]+1}"
              f" medlum={ml:5.1f} rgb={col}")
    ax, ay = ANCHOR[variant]
    cw, ch = CANVAS
    cands = [r for r in rep if r[0] < 300 and r[1] > 8]
    if not cands:
        print("   !! no digit candidate")
        continue
    area, inset, bx, col, ml = max(cands, key=lambda r: r[0])
    icx = (bx[0] + bx[2]) / 2
    icy = (bx[1] + bx[3]) / 2
    fx = (icx - ax) / cw
    fy = (icy - ay) / ch
    print(f"   DIGIT {bx} centre=({icx},{icy}) canvas={fx*100:.2f}% {fy*100:.2f}%"
          f"  -> left={fx-0.00907:.5f}W top={fy-0.018130:.5f}W .. box-top={fy*ch/ (ch):.5f}")
    print(f"   css left={(fx*cw*2)/ (cw*2):.5f}  left_of_box_of_canvasW={(fx-0.00907):.5f}")
    print(f"   css top offset of canvasW = {fy:.5f} (centre)  box top = {fy-0.009065:.5f}")
