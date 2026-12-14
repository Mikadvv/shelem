"""Precise geometry of a login-panel PNG (measured on the ACTUAL runtime asset,
at 1x, so numbers can be copied straight into CSS).

Usage: python tools/panel-geom.py <panel.png> [--outdir DIR] [--scale N]

Method
  * background = per-pixel colour of the panel's own body: sample the interior
    colour, then treat anything far from it as "content".
  * the Google capsule is the only element with a near-white tile AND a
    saturated rainbow band, so they are found by colour class and then closed
    up into one box.
  * the guest capsule is the widest content run strictly between the Google
    capsule and the rules row.
  * the checkbox square is the only closed bright-gold ring below the guest
    capsule, right of centre.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw


def classes(a):
    rgb = a[..., :3].astype(np.float32)
    al = a[..., 3].astype(np.float32) / 255.0
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(2), rgb.min(2)
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    sat = mx - mn
    white = (luma > 205) & (sat < 30)
    rain = (sat > 60) & (luma > 60)
    cool = (sat < 78) & (luma > 55) & (luma < 236)
    gold = (r > 140) & (g > 98) & (b < 150) & (r - b > 40)
    return dict(rgb=rgb, al=al, luma=luma, sat=sat,
                white=white, rain=rain, cool=cool, gold=gold,
                solid=al > 0.35)


def box(mask, W, H, tag, minrun=1):
    ys, xs = np.where(mask)
    if not xs.size:
        print(f"  {tag}: none")
        return None
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    print(f"  {tag}: x {x0}-{x1} y {y0}-{y1} w {x1-x0+1} h {y1-y0+1} "
          f"| fx {x0/W:.4f}-{(x1+1)/W:.4f} fy {y0/H:.4f}-{(y1+1)/H:.4f} "
          f"| cx {(x0+x1+1)/2/W:.4f} cy {(y0+y1+1)/2/H:.4f}")
    return (x0, y0, x1 + 1, y1 + 1)


def runs(mask_1d, minlen=1):
    on = mask_1d
    out, s = [], None
    for i, v in enumerate(on):
        if v and s is None:
            s = i
        elif not v and s is not None:
            if i - s >= minlen:
                out.append((s, i - 1))
            s = None
    if s is not None and len(on) - s >= minlen:
        out.append((s, len(on) - 1))
    return out


def main():
    src = sys.argv[1]
    outdir = sys.argv[sys.argv.index("--outdir") + 1] if "--outdir" in sys.argv else None
    scale = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 1.0
    im = Image.open(src).convert("RGBA")
    if scale != 1.0:
        im = im.resize((round(im.width / scale), round(im.height / scale)), Image.LANCZOS)
    a = np.asarray(im)
    H, W = a.shape[:2]
    c = classes(a)
    print(f"{os.path.basename(src)}  {W}x{H}  aspect {W/H:.4f}")

    solid_rows = c["solid"].sum(1)
    nz = np.where(solid_rows > W * 0.05)[0]
    print(f"  content rows {nz.min()}-{nz.max()}" if nz.size else "  content rows none")
    solid_cols = c["solid"].sum(0)
    nzx = np.where(solid_cols > H * 0.05)[0]
    if nzx.size:
        print(f"  content cols {nzx.min()}-{nzx.max()}")

    # ---- Google capsule ------------------------------------------------
    white = c["white"].copy()
    rain = c["rain"].copy()
    # ignore the outer frame area by requiring the row to hold >2% content
    band = np.where((white.sum(1) + rain.sum(1)) > W * 0.03)[0]
    gbox = None
    if band.size:
        y0, y1 = int(band.min()), int(band.max())
        sub = (white | rain)[y0:y1 + 1]
        colruns = runs(sub.sum(0) > (y1 - y0) * 0.25, minlen=3)
        if colruns:
            x0, x1 = colruns[0][0], colruns[-1][1]
            print(f"  google inner (white+rainbow): x {x0}-{x1} y {y0}-{y1} "
                  f"w {x1-x0+1} h {y1-y0+1} | fx {x0/W:.4f}-{(x1+1)/W:.4f} "
                  f"fy {y0/H:.4f}-{(y1+1)/H:.4f}")
            gbox = (x0, y0, x1 + 1, y1 + 1)
            q = sub[:, x0:x1 + 1]
            wcol = q[:max(1, q.shape[0] // 2)].sum(1) if q.size else None
            # white tile width: first columns that are majority white
            wcols = np.where(q.mean(0) > 0.5)[0]
            if wcols.size:
                print(f"  google white tile: x {x0+wcols.min()}-{x0+wcols.max()} "
                      f"w {wcols.max()-wcols.min()+1} | fh_of_cap "
                      f"{(wcols.max()-wcols.min()+1)/(y1-y0+1):.3f}")

    # ---- guest capsule --------------------------------------------------
    gtop = (gbox[3] + 4) if gbox else int(H * 0.5)
    gbot = int(H * 0.90)
    sub = c["cool"] & c["solid"]
    sub[:gtop] = False
    sub[gbot:] = False
    rowsum = sub.sum(1)
    band = np.where(rowsum > W * 0.20)[0]
    if band.size:
        y0, y1 = int(band.min()), int(band.max())
        colruns = runs((sub[y0:y1 + 1].sum(0) > (y1 - y0) * 0.5), minlen=4)
        if colruns:
            big = max(colruns, key=lambda t: t[1] - t[0])
            print(f"  guest capsule: x {big[0]}-{big[1]} y {y0}-{y1} "
                  f"w {big[1]-big[0]+1} h {y1-y0+1} | fx {big[0]/W:.4f}-{(big[1]+1)/W:.4f} "
                  f"fy {y0/H:.4f}-{(y1+1)/H:.4f}")

    # ---- checkbox square ------------------------------------------------
    top = int(H * 0.60)
    g = c["gold"].copy()
    g[:top] = False
    # a checkbox ring is a small box with a bright gold border, empty centre
    colruns = runs(g.sum(0) > 2, minlen=2)
    best = None
    for x0, x1 in colruns:
        wdt = x1 - x0 + 1
        if not (0.02 * W < wdt < 0.10 * W):
            continue
        rows = np.where(g[:, x0:x1 + 1].sum(1) > wdt * 0.5)[0]
        if not rows.size:
            continue
        rr = runs(rows > 0, minlen=2)
        for y0, y1 in rr:
            hh = y1 - y0 + 1
            if abs(hh - wdt) < 0.35 * wdt:      # roughly square
                best = (x0, y0, x1 + 1, y1 + 1)
    if best:
        x0, y0, x1, y1 = best
        print(f"  checkbox square: x {x0}-{x1} y {y0}-{y1} w {x1-x0+1} h {y1-y0+1} "
              f"| fx {x0/W:.4f}-{(x1+1)/W:.4f} fy {y0/H:.4f}-{(y1+1)/H:.4f}")
    else:
        print("  checkbox square: not found")

    if outdir:
        os.makedirs(outdir, exist_ok=True)
        ov = im.convert("RGB")
        d = ImageDraw.Draw(ov)
        if gbox:
            d.rectangle(gbox, outline=(0, 255, 255), width=2)
        ov.save(os.path.join(outdir, "panel-geom.png"))
        print("  wrote", os.path.join(outdir, "panel-geom.png"))


if __name__ == "__main__":
    main()
