"""Measure baked sub-elements inside a login-panel PNG.

Usage: python tools/panel-probe.py <panel.png> [--outdir DIR]

Prints, in panel-pixel coordinates and as fractions of panel w/h:
  * first content row            -> title-plaque top
  * white "G" segment box        -> left cap of the Google capsule
  * rainbow capsule box          -> full Google capsule
  * bright-gold checkbox square  -> checkbox hit box
  * guest capsule (cool metal)   -> guest button box
Also writes a debug overlay PNG with the measured boxes drawn.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw

def main():
    src = sys.argv[1]
    outdir = None
    if "--outdir" in sys.argv:
        outdir = sys.argv[sys.argv.index("--outdir") + 1]
    im = Image.open(src).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    rgb = a[..., :3]
    al = a[..., 3]
    H, W = rgb.shape[:2]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(2); mn = rgb.min(2)
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    sat = mx - mn

    solid = al > 40
    print(f"size {W}x{H}  aspect {W/H:.4f}")

    def box(m, tag):
        if not m.any():
            print(f"{tag}: none")
            return None
        ys, xs = np.where(m)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        print(f"{tag}: x {x0}-{x1}  y {y0}-{y1}  w {x1-x0+1}  h {y1-y0+1}  "
              f"cx {(x0+x1)/2:.1f}  fw {(x1-x0+1)/W:.4f}  fh {(y1-y0+1)/H:.4f}  "
              f"fx0 {x0/W:.4f}  fy0 {y0/H:.4f}")
        return (x0, y0, x1, y1)

    # 1) content start
    rows = solid.sum(1)
    nz = np.where(rows > W * 0.02)[0]
    print(f"first solid row {nz.min() if nz.size else -1}  last {nz.max() if nz.size else -1}")

    # 2) white "G" tile: near-white, low saturation, in the upper-middle
    white = solid & (luma > 225) & (sat < 26)
    white[:int(H * 0.18)] = False
    white[int(H * 0.62):] = False
    wbox = box(white, "white-tile")

    # 3) rainbow capsule: saturated, mid-bright, right of the white tile
    rain = solid & (sat > 55) & (luma > 70)
    if wbox:
        rain[:, : wbox[2] + 4] = False
    rain[:int(H * 0.18)] = False
    rain[int(H * 0.62):] = False
    # keep the row band holding the most saturated pixels (capsule interior)
    prow = rain.sum(1)
    band = np.where(prow > W * 0.15)[0]
    if band.size:
        y0b, y1b = band.min(), band.max()
        rbox = box(rain[y0b:y1b + 1], "rainbow")
        if rbox:
            rbox = (rbox[0], y0b + rbox[1], rbox[2], y0b + rbox[3])

    # 4) bright gold: checkbox border is the brightest small gold cluster low-centre-left
    gold = solid & (r > 150) & (g > 105) & (b < 140) & (r - b > 45)
    chk_band = gold[int(H * 0.62):int(H * 0.95)]
    ys, xs = np.where(chk_band)
    if ys.size:
        y0 = int(H * 0.62)
        # cluster columns: histogram peaks
        hist = np.bincount(xs, minlength=W)
        on = hist > 3
        runs = []
        s = None
        for i, v in enumerate(on):
            if v and s is None:
                s = i
            elif not v and s is not None:
                runs.append((s, i - 1)); s = None
        if s is not None:
            runs.append((s, W - 1))
        print("gold col-runs in checkbox band: " +
              ", ".join(f"{x0}-{x1}" for x0, x1 in runs))
        sub = chk_band.copy()
        if runs:
            # widest run = checkbox square side
            rr = max(runs, key=lambda t: t[1] - t[0])
            sub[:, : rr[0] - 2] = False
            sub[:, rr[1] + 3:] = False
        box(sub, "checkbox-band")

    # 5) guest capsule: cool desaturated metal, band below the Google capsule
    ytop = int(H * 0.50)
    ybot = int(H * 0.80)
    if rain is not None:
        ytop = max(ytop, rbox[3] + int(H * 0.02) if rbox else ytop)
    cool = solid & (sat < 70) & (luma > 60) & (luma < 232)
    cool[:ytop] = False
    cool[ybot:] = False
    prow = cool.sum(1)
    band = np.where(prow > W * 0.2)[0]
    if band.size:
        gbox = box(cool[band.min():band.max() + 1], "guest-capsule")
        if gbox:
            gbox = (gbox[0], band.min() + gbox[1], gbox[2], band.min() + gbox[3])

    if outdir:
        os.makedirs(outdir, exist_ok=True)
        ov = im.convert("RGB").copy()
        d = ImageDraw.Draw(ov)
        for bx, col in ((wbox, (0, 255, 255)), (rbox, (255, 0, 255)), (gbox, (0, 255, 0))):
            if bx:
                d.rectangle(bx, outline=col, width=2)
        ov.save(os.path.join(outdir, "panel-probe.png"))
        print("wrote", os.path.join(outdir, "panel-probe.png"))

if __name__ == "__main__":
    main()
