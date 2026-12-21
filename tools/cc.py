"""Connected components of an RGBA layer by alpha, as a standalone tool.

Usage: python tools/cc.py <image.png> [--alpha 0.35] [--minarea 400] [--top 20]
                             [--gap 6] [--outdir DIR]

Builds per-row runs of `alpha > A`, merges runs on adjacent rows when they
overlap once grown by `--gap` (so a gemstone touching the frame is one blob),
and reports each component's bbox in px and as fractions of the image.
Also writes a labelled overlay for visual confirmation.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def runs_of(row, minlen=1):
    out, s = [], None
    for i, v in enumerate(row):
        if v and s is None:
            s = i
        elif not v and s is not None:
            if i - s >= minlen:
                out.append((s, i - 1))
            s = None
    if s is not None and len(row) - s >= minlen:
        out.append((s, len(row) - 1))
    return out


def components(mask, gap=0):
    """Returns (x0,y0,x1,y1,area) with x1/y1 exclusive."""
    comps = []
    prev = []          # list of [xs, xe, id]
    for y in range(mask.shape[0]):
        cur = []
        for x0, x1 in runs_of(mask[y]):
            hit = None
            for p in prev:
                if x0 <= p[1] + gap and x1 >= p[0] - gap:
                    if hit is None:
                        hit = p
                    else:
                        hit[0] = min(hit[0], p[0])
                        hit[1] = max(hit[1], p[1])
                        hit[2] = min(hit[2], p[2])
            if hit is None:
                cur.append([x0, x1, len(comps)])
                comps.append([x0, y, x1, y + 1, 0, None])
            else:
                hit[0] = min(hit[0], x0)
                hit[1] = max(hit[1], x1)
                c = comps[hit[2]]
                if c[5] is not None and c[5] != y:      # left a gap
                    c[4] = c[4]                            # keep area
                c[0] = min(c[0], x0); c[2] = max(c[2], x1)
                c[3] = y + 1
                c[4] += x1 - x0 + 1
                c[5] = y
                cur.append(hit)
        prev = cur
    return [tuple(c[:5]) for c in comps]


def main():
    src = sys.argv[1]
    gv = lambda f, d: float(sys.argv[sys.argv.index(f) + 1]) if f in sys.argv else d
    av = lambda f, d: int(sys.argv[sys.argv.index(f) + 1]) if f in sys.argv else d
    thr = gv("--alpha", 0.35)
    minarea = av("--minarea", 400)
    topn = av("--top", 25)
    gap = av("--gap", 6)
    outdir = sys.argv[sys.argv.index("--outdir") + 1] if "--outdir" in sys.argv else None

    im = Image.open(src).convert("RGBA")
    a = np.asarray(im)
    al = a[..., 3] / 255.0
    H, W = al.shape
    comps = components(al > thr, gap=gap)
    comps = [c for c in comps if c[4] >= minarea]
    comps.sort(key=lambda c: -c[4])
    print(f"{os.path.basename(src)} {W}x{H}  components>= {minarea}px: {len(comps)}")
    for i, (x0, y0, x1, y1, area) in enumerate(comps[:topn]):
        print(f"  #{i:2d} x {x0:4d}-{x1-1:4d} y {y0:4d}-{y1-1:4d} "
              f"w {x1-x0:4d} h {y1-y0:4d} area {area:7d} | "
              f"fx {x0/W:.4f}-{x1/W:.4f} fy {y0/H:.4f}-{y1/H:.4f}")
    if outdir:
        os.makedirs(outdir, exist_ok=True)
        out = os.path.join(outdir, "cc.png")
        ov = im.convert("RGB")
        d = ImageDraw.Draw(ov)
        for i, (x0, y0, x1, y1, area) in enumerate(comps[:topn]):
            d.rectangle((x0, y0, x1 - 1, y1 - 1), outline=(255, 0, 255), width=1)
            d.rectangle((x0, y0, x0 + 4, y0 + 11), fill=(0, 0, 0))
            d.text((x0 + 2, y0 + 1), str(i), fill=(0, 255, 0))
        ov.save(out)
        print("wrote", out)


if __name__ == "__main__":
    main()
