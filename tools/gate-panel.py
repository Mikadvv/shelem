"""Find the login-panel sub-element rectangles in the NEW PSD panel layer.

Usage: python tools/gate-panel.py <panel.png> [--outdir DIR] [--preview x0,y0,x1,y1]

The new panel (Gemini_Generated_Image (4)) is a dark-navy card with:
  * a gold title plaque overlapping its top edge,
  * a gold-framed Google capsule (white G tile + rainbow fill),
  * a gold-framed navy guest capsule,
  * a rules row (Persian text + an empty gold square) near the bottom,
  * a small "نسخه ۲.۰" plaque at the bottom-left of the card.
It prints every rectangle as px + fractions of the panel box, and writes a
labelled overlay so the numbers can be eyeballed against the art.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw


def runs(on, minlen=2):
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


def frac(tag, x0, y0, x1, y1, W, H):
    """x1,y1 exclusive."""
    print(f"{tag:22s} px x {x0:4d}-{x1-1:4d} y {y0:4d}-{y1-1:4d} "
          f"w {x1-x0:4d} h {y1-y0:4d}")
    print(f"{'':22s} fx {x0/W:.4f}-{x1/W:.4f} fy {y0/H:.4f}-{y1/H:.4f} "
          f"fw {(x1-x0)/W:.4f} fh {(y1-y0)/H:.4f} cx {(x0+x1)/2/W:.4f} cy {(y0+y1)/2/H:.4f}")


def main():
    src = sys.argv[1]
    outdir = sys.argv[sys.argv.index("--outdir") + 1] if "--outdir" in sys.argv else None
    im = Image.open(src).convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3] / 255.0
    H, W = rgb.shape[:2]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    sat = rgb.max(2) - rgb.min(2)
    op = al > 0.35
    print(f"{os.path.basename(src)} {W}x{H} aspect {W/H:.4f}")

    # ---- Google capsule fill: strongly saturated, mid luma, wide rows -----
    rain0 = op & (sat > 70) & (luma > 60)
    # a frame gemstone is a narrow blob; the capsule fill is a wide contiguous
    # run, so require the longest run in the row to exceed 25% of the width.
    longrun = np.zeros(H, int)
    for y in range(H):
        rr = runs(rain0[y], minlen=2)
        longrun[y] = max((e - s + 1 for s, e in rr), default=0)
    rain = rain0.copy()
    rain[longrun < W * 0.25] = False
    rowsum = rain.sum(1)
    band = np.where(rowsum > W * 0.30)[0]
    gbox = None
    if band.size:
        y0, y1 = int(band.min()), int(band.max()) + 1
        # grow vertically while the row still holds a wide saturated run
        while y0 > 0 and rain[y0 - 1].sum() > W * 0.30:
            y0 -= 1
        while y1 < H and rain[y1].sum() > W * 0.30:
            y1 += 1
        cols = rain[y0:y1].sum(0) > (y1 - y0) * 0.6
        cr = runs(cols, minlen=4)
        if cr:
            big = max(cr, key=lambda t: t[1] - t[0])
            frac("google-rainbow", big[0], y0, big[1] + 1, y1, W, H)
            # white tile immediately left of the rainbow, same row band
            white = op & (luma > 208) & (sat < 32)
            wcols = white[y0:y1].sum(0) > (y1 - y0) * 0.55
            wc = [t for t in runs(wcols, minlen=4) if t[0] < big[0]]
            if wc:
                w = max(wc, key=lambda t: t[1] - t[0])
                frac("google-white-tile", w[0], y0, big[0], y1, W, H)
                frac("google-capsule", w[0], y0, big[1] + 1, y1, W, H)
                gbox = (w[0], y0, big[1] + 1, y1)

    # ---- guest capsule: cool metal band under the Google capsule ----------
    if gbox:
        top = gbox[3] + 3
        cool = op & (sat < 80) & (luma > 70) & (luma < 240)
        cool[:top] = False
        cool[int(H * 0.92):] = False
        rowsum = cool.sum(1)
        band = np.where(rowsum > W * 0.40)[0]
        if band.size:
            y0, y1 = int(band.min()), int(band.max()) + 1
            cols = cool[y0:y1].sum(0) > (y1 - y0) * 0.6
            cr = runs(cols, minlen=6)
            if cr:
                big = max(cr, key=lambda t: t[1] - t[0])
                frac("guest-capsule", big[0], y0, big[1] + 1, y1, W, H)
                gtop = y1

    # ---- rules row: any content below the guest capsule -------------------
    if gbox:
        rtop = (gtop if 'gtop' in dir() else gbox[3]) + 3
        content = op & ~rain
        content[:rtop] = False
        content[int(H * 0.97):] = False
        rowsum = content.sum(1)
        band = np.where(rowsum > W * 0.05)[0]
        if band.size:
            y0, y1 = int(band.min()), int(band.max()) + 1
            cols = content[y0:y1].sum(0) > 0
            cr = runs(cols, minlen=2)
            if cr:
                frac("rules-row", cr[0][0], y0, cr[-1][1] + 1, y1, W, H)
                # checkbox = rightmost gap between the text and the card edge,
                # i.e. the bright-gold square: search the last 35% of cols
                gold = op & (r > 150) & (g > 110) & (b < 150) & (r - b > 45)
                sub = gold[y0:y1, int(W * 0.60):]
                if sub.any():
                    ys, xs = np.where(sub)
                    x0 = int(W * 0.60) + int(xs.min()); x1 = int(W * 0.60) + int(xs.max()) + 1
                    yy0 = y0 + int(ys.min()); yy1 = y0 + int(ys.max()) + 1
                    frac("checkbox-square", x0, yy0, x1, yy1, W, H)

    if outdir:
        os.makedirs(outdir, exist_ok=True)
        out = os.path.join(outdir, "gate-panel-geom.png")
        ov = im.convert("RGB")
        d = ImageDraw.Draw(ov)
        SL = 6
        for i, (bx, col) in enumerate([(gbox, (0, 255, 255))]):
            if bx:
                d.rectangle((bx[0], bx[1], bx[2] - 1, bx[3] - 1), outline=col, width=2)
        ov.save(out)
        print("wrote", out)


if __name__ == "__main__":
    main()
