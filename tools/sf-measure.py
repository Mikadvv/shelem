"""Measure the SHIPPED seat canvases: true size, the ring box (alpha), and the
erased digit patch inside the star badge — the flat blob the eraser left behind.
Everything the CSS positions must be measured on the image actually drawn."""
import numpy as np
from PIL import Image

for variant in ("gold", "silver"):
    p = rf"D:\shelem\backend\cmd\play\web\assets\ui-t\sf-{variant}.png"
    im = Image.open(p)
    a = np.asarray(im).astype(np.float64)
    H, W = a.shape[:2]
    alpha = a[..., 3]
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    ys, xs = np.nonzero(alpha > 8)
    print(f"=== {variant}  size={W}x{H} aspect={H/W:.4f}  alpha bbox=({xs.min()},{ys.min()},{xs.max()},{ys.max()})")
    # the ring: opaque gold pixels
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    op = alpha > 200
    gold = op & (R - B > 45)
    gy, gx = np.nonzero(gold)
    print(f"    opaque-gold bbox=({gx.min()},{gy.min()},{gx.max()},{gy.max()}) n={gold.sum()}")
    # flat patches: 5x5 std of luminance, inside opaque area
    from numpy.lib.stride_tricks import sliding_window_view
    win = sliding_window_view(lum, (5, 5))
    std = win.std(axis=(2, 3))
    flat = np.zeros((H, W), bool)
    flat[2:H - 2, 2:W - 2] = std < 1.6
    ok = flat & op
    # restrict to the bottom-left quadrant region where the star badge sits
    reg = np.zeros((H, W), bool)
    reg[int(H * 0.72):, :int(W * 0.55)] = True
    cand = ok & reg
    # largest blob of cand
    from collections import deque
    seen = np.zeros(cand.shape, bool)
    best = []
    for yy in range(cand.shape[0]):
        for xx in range(cand.shape[1]):
            if cand[yy, xx] and not seen[yy, xx]:
                q = deque([(yy, xx)]); seen[yy, xx] = True; px = []
                while q:
                    cy, cx = q.popleft(); px.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and cand[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
                if len(px) > len(best):
                    best = px
    if not best:
        print("    !! no flat patch found")
        continue
    py = np.array([q[0] for q in best]); px_ = np.array([q[1] for q in best])
    print(f"    flat patch n={len(best)} box=({px_.min()},{py.min()},{px_.max()},{py.max()})"
          f" centre=({px_.mean():.1f},{py.mean():.1f})  frac x={px_.mean()/W*100:.2f}% y={py.mean()/H*100:.2f}%")
    # the star badge itself: gold pixels below y=0.85H, left of 0.5W
    sb = gold.copy()
    lim = np.zeros_like(sb)
    lim[int(H * 0.80):, :int(W * 0.5)] = True
    sb &= lim
    if sb.sum() > 50:
        by, bx = np.nonzero(sb)
        print(f"    star-badge gold near bottom-left: box=({bx.min()},{by.min()},{bx.max()},{by.max()})"
              f" centre=({(bx.min()+bx.max())/2:.1f},{(by.min()+by.max())/2:.1f}) n={sb.sum()}")
