"""Cut a PSD's layers out as transparent PNGs.

    python tools/psd-extract.py "<file.psd>" <outdir> [--min-alpha 8] [--pad 1]

Why this exists: a hand-separated PSD is a better source than a generated sheet.
A sheet has to be *guessed* at — a rect is measured around a blob and the blob's
neighbours are one pixel away from being dragged in — while a layer carries its
own mask, its own rectangle and its own name. So the pipeline is: export every
layer, trim it to its real pixels, and write a manifest (size, coverage, mean
colour) that says which layers are elements and which are grounds.

Writes <outdir>/L<index>_<slug>.png — cropped to the layer's own non-transparent
bbox with `--pad` pixels of margin, alpha kept — and <outdir>/layers.json.
"""
import json
import os
import re
import sys

import numpy as np
from PIL import Image
from psd_tools import PSDImage


def slug(name, index):
    s = re.sub(r"[^A-Za-z0-9]+", "-", (name or "").strip()).strip("-").lower()
    if not s or s.startswith("layer"):
        s = "layer"
    return "%s-%03d" % (s, index)


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    src, out = argv[1], argv[2]
    min_alpha = 8
    pad = 1
    if "--min-alpha" in argv:
        min_alpha = int(argv[argv.index("--min-alpha") + 1])
    if "--pad" in argv:
        pad = int(argv[argv.index("--pad") + 1])
    os.makedirs(out, exist_ok=True)

    psd = PSDImage.open(src)
    W, H = psd.size
    print("psd %s  canvas %dx%d  channels %d" % (os.path.basename(src), W, H, psd.channels))

    manifest = []
    layers = []

    def walk(node, depth, path):
        for layer in node:
            if layer.is_group():
                walk(layer, depth + 1, path + [layer.name])
                continue
            layers.append((path, layer))

    walk(psd, 0, [])

    for i, (path, layer) in enumerate(layers):
        bb = layer.bbox
        try:
            arr = np.asarray(layer.numpy())  # (h, w, 4) uint8
        except Exception as exc:  # a layer with no pixel data at all
            print("  %-4d SKIP %-22s %s" % (i, layer.name, exc))
            continue
        # psd-tools hands a layer back as float in 0..1 (not uint8 in 0..255), and
        # a 24-bit layer comes back with no alpha channel at all. Both have to be
        # normalised here or every threshold below is measured on the wrong scale
        # and every layer looks empty.
        if arr.dtype.kind == "f":
            arr = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
        if arr.ndim == 2:
            arr = np.dstack([arr, np.full(arr.shape, 255, np.uint8)])
        if arr.shape[2] == 3:
            arr = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
        elif arr.shape[2] > 4:
            arr = arr[:, :, :4]
        a = arr[:, :, 3]
        ys, xs = np.nonzero(a > min_alpha)
        name = slug(layer.name, i)
        if len(xs) == 0:  # fully transparent: a guide layer, not art
            manifest.append({"index": i, "name": layer.name, "slug": name, "psd_bbox": list(bb),
                             "file": None, "empty": True})
            print("  %-4d EMPTY %-22s psd %s" % (i, layer.name, bb))
            continue
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
        x1 = min(arr.shape[1], x1 + pad); y1 = min(arr.shape[0], y1 + pad)
        crop = arr[y0:y1, x0:x1]
        file = "L%03d_%s.png" % (i, name)
        Image.fromarray(crop, "RGBA").save(os.path.join(out, file))

        opaque = crop[:, :, 3] > 250
        n_op = int(opaque.sum())
        mean = [int(v) for v in crop[:, :, :3][opaque].mean(axis=0)] if n_op else [0, 0, 0]
        # Where the layer sits in the page, and how much of its own rectangle it
        # actually paints: a "ground" fills it, an "element" is mostly holes.
        page = [bb[0] + x0, bb[1] + y0, bb[0] + x1, bb[1] + y1]
        rec = {"index": i, "name": layer.name, "slug": name, "file": file,
               "empty": False, "dir": "/".join(path),
               "trim": [x1 - x0, y1 - y0], "page_box": page,
               "psd_bbox": list(bb),
               "coverage": round(n_op / float((x1 - x0) * (y1 - y0)), 3),
               "opaque": n_op, "mean_rgb": mean,
               "page_fill": round(n_op / float(W * H), 4)}
        manifest.append(rec)
        print("  %-4d %-22s %4dx%-4d at (%-4d,%-4d) cover %.2f  rgb %-14s %s"
              % (i, layer.name, x1 - x0, y1 - y0, page[0], page[1], rec["coverage"],
                 ",".join(map(str, mean)), "GROUND" if rec["coverage"] > .85 else ""))

    with open(os.path.join(out, "layers.json"), "w", encoding="utf-8") as fh:
        json.dump({"source": os.path.basename(src), "canvas": [W, H], "layers": manifest},
                  fh, ensure_ascii=False, indent=1)
    print("%d layers, %d written to %s" % (len(layers), sum(1 for m in manifest if m["file"]), out))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
