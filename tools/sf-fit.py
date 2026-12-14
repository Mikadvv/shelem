from PIL import Image
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
ANG = np.deg2rad(np.array([-90, -18, 54, 126, 198], dtype=float))
RI = 0.382  # inner radius ratio of a pentagram


def star_path(t):  # t in [0,1) -> unit point on the 10-gon boundary
    idx = t * 10
    seg = np.floor(idx).astype(int) % 10
    frac = idx - np.floor(idx)
    pts = []
    for k in range(10):
        ang = ANG[k // 2]
        r = 1.0 if k % 2 == 0 else RI
        pts.append((r * np.cos(ang), r * np.sin(ang)))
    pts = np.array(pts)
    a = pts[seg]
    b = pts[(seg + 1) % 10]
    return a + (b - a)[:, None] * frac[:, None]


def fit(name, cxr, cyr, rr):
    im = np.asarray(Image.open(base + "\\" + name + ".png").convert("RGB")).astype(float)
    H, W, _ = im.shape
    lum = im @ np.array([0.299, 0.587, 0.114])
    gy, gx = np.gradient(lum)
    mag = np.hypot(gx, gy)
    N = 480
    t = (np.arange(N) + 0.5) / N
    unit = star_path(t)  # (N,2) as (x,y)
    best = None
    for R in rr:
        px = unit[:, 0][None, :] * R
        py = unit[:, 1][None, :] * R
        for cy in cyr:
            yy = np.clip(np.round(py + cy).astype(int), 0, H - 1)
            for cx in cxr:
                xx = np.clip(np.round(px + cx).astype(int), 0, W - 1)
                score = mag[yy, xx].mean()
                if best is None or score > best[0]:
                    best = (score, cx, cy, R)
    s, cx, cy, R = best
    print("%s  centre=(%d,%d) R=%.1f score=%.2f  -> left %.2f%% top %.2f%%  width%% %.2f"
          % (name, cx, cy, R, s, cx / W * 100, cy / H * 100, 2 * R / W * 100))
    return cx, cy, R


for nm in ("sf-silver", "sf-gold"):
    fit(nm, range(118, 152), range(420, 456), np.arange(32, 54, 0.5))
