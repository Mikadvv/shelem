"""Export the NEW gate PSD's visible layers as RGBA PNGs, cropped to content.

Source of truth: D:\\shelem\\استایل جدید\\seprated items - Copy.psd  (864x1152)
Layer stack (top-level, only these are visible):
  0 'Layer 3'                  full canvas, flat navy  -> psd-bg.png
  1 'Gemini_Generated_Image'   the framed playfield poster -> g-frame.png
  2 'Gemini_Generated_Image (3)' three-person cast + card fans -> g-cast.png
  3 'Gemini_Generated_Image (4)' the whole login panel -> g-panel.png
  4 'Layer 2'                  the brand lockup -> g-logo.png

Each cut is written twice: `<name>.png` (cropped to its alpha bbox) and
`<name>-canvas.png` (pasted at its exact canvas position on 864x1152), so
either the "fit to screen" or the "absolute at canvas fraction" layout can be
driven from the same numbers.

Usage: python tools/psd-gate.py [--outdir DIR] [--psd PATH]
"""
import os, sys
import numpy as np
from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\seprated items - Copy.psd"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-g"
NAMES = ["psd-bg", "g-frame", "g-cast", "g-panel", "g-logo"]
THR = 0.02          # alpha threshold for the content bbox


def rgba_of(layer):
    a = layer.numpy()
    if a.ndim == 2:                       # greyscale -> replicate
        a = np.dstack([a] * 3 + [np.ones_like(a)])
    elif a.shape[2] == 3:                 # no alpha -> opaque
        a = np.dstack([a, np.ones(a.shape[:2], np.float32)])
    return a


def main():
    psd_path = sys.argv[sys.argv.index("--psd") + 1] if "--psd" in sys.argv else PSD
    outdir = sys.argv[sys.argv.index("--outdir") + 1] if "--outdir" in sys.argv else OUT
    os.makedirs(outdir, exist_ok=True)

    p = PSDImage.open(psd_path)
    W, H = p.width, p.height
    print(f"{os.path.basename(psd_path)}  canvas {W}x{H}")
    visible = [i for i in range(len(p)) if p[i].visible]
    print("visible top-level layers:", visible)

    for i, name in enumerate(NAMES):
        l = p[i]
        a = rgba_of(l)
        x0, y0, x1, y1 = l.bbox

        # full-canvas copy, so canvas fractions stay exact
        cv = np.zeros((H, W, 4), np.float32)
        cv[y0:y1, x0:x1] = a
        Image.fromarray((cv * 255).round().astype(np.uint8), "RGBA").save(
            os.path.join(outdir, name + "-canvas.png"))

        # content bbox inside the layer
        al = a[..., 3]
        m = al > THR
        if m.any():
            ys, xs = np.where(m)
            cx0, cx1 = int(xs.min()), int(xs.max()) + 1
            cy0, cy1 = int(ys.min()), int(ys.max()) + 1
        else:
            cx0, cy0, cx1, cy1 = 0, 0, a.shape[1], a.shape[0]
        crop = (a[cy0:cy1, cx0:cx1] * 255).round().astype(np.uint8)
        Image.fromarray(crop, "RGBA").save(os.path.join(outdir, name + ".png"))

        # same content bbox expressed in CANVAS pixels (what CSS needs)
        gx0, gy0 = x0 + cx0, y0 + cy0
        gx1, gy1 = x0 + cx1, y0 + cy1
        print(f"  [{i}] {name:8s} layer {x0},{y0}-{x1},{y1} "
              f"content {cx1-cx0}x{cy1-cy0} at layer+({cx0},{cy0})")
        print(f"      canvas px x {gx0}-{gx1-1} y {gy0}-{gy1-1} "
              f"| fx {gx0/W:.4f}-{gx1/W:.4f} fy {gy0/H:.4f}-{gy1/H:.4f} "
              f"| fw {(gx1-gx0)/W:.4f} fh {(gy1-gy0)/H:.4f}")
        print(f"      aspect {(gx1-gx0)/(gy1-gy0):.4f}")
    print("wrote to", outdir)


if __name__ == "__main__":
    main()
