"""Read the owner's table PSD: what is in it, what is shown, what is hidden.

    python tools/psd-miz.py [--all]

The owner arranges these files by hand and hides the pieces they are still
deciding about, so visibility is part of the design: a hidden layer is not art.
This dumps every layer with its own name, its page box, how much of its own
rectangle it paints (a ground fills its box, an element is mostly holes) and
whether it is shown; exports the shown ones trimmed to `.psd-miz/`; and writes
the visible-only composite (psd-tools already skips hidden layers) so the file
can be looked at as the owner sees it.
"""
import json
import os
import re
import sys

import numpy as np
from PIL import Image
from psd_tools import PSDImage

SRC = r"D:\shelem\استایل جدید\seprated items miz.psd"
OUT = r"D:\shelem\.psd-miz"


def slug(name, index):
    s = re.sub(r"[^A-Za-z0-9]+", "-", (name or "").strip()).strip("-").lower()
    if not s or s.startswith("layer"):
        s = "layer"
    return "%s-%03d" % (s, index)


def main():
    os.makedirs(OUT, exist_ok=True)
    psd = PSDImage.open(SRC)
    W, H = psd.size
    print("psd %s  canvas %dx%d  channels %d  mode %s"
          % (os.path.basename(SRC), W, H, psd.channels, psd.color_mode))
    print()

    rows = []
    index = [0]

    def walk(node, path, depth):
        for layer in node:
            shown = bool(getattr(layer, "visible", True))
            label = ("  " * depth) + (layer.name or "?")
            if layer.is_group():
                print("  %-4s %-46s GROUP  %s" % (index[0], label, "shown" if shown else "HIDDEN"))
                index[0] += 1
                walk(layer, path + [layer.name], depth + 1)
                continue
            i = index[0]
            index[0] += 1
            bb = layer.bbox
            try:
                arr = np.asarray(layer.numpy())
            except Exception as exc:
                print("  %-4d %-46s SKIP %s" % (i, label, exc))
                rows.append({"index": i, "name": layer.name, "dir": "/".join(path),
                             "visible": shown, "error": str(exc)})
                continue
            if arr.dtype.kind == "f":
                arr = np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8)
            if arr.ndim == 2:
                arr = np.dstack([arr, np.full(arr.shape, 255, np.uint8)])
            if arr.shape[2] == 3:
                arr = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
            elif arr.shape[2] > 4:
                arr = arr[:, :, :4]
            alpha = arr[:, :, 3]
            ys, xs = np.nonzero(alpha > 8)
            if len(xs) == 0:
                print("  %-4d %-46s EMPTY  bbox %s  %s" % (i, label, bb, "shown" if shown else "HIDDEN"))
                rows.append({"index": i, "name": layer.name, "dir": "/".join(path),
                             "visible": shown, "empty": True, "psd_bbox": list(bb)})
                continue
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            crop = arr[y0:y1, x0:x1]
            opaque = crop[:, :, 3] > 250
            n_op = int(opaque.sum())
            cov = round(n_op / float((x1 - x0) * (y1 - y0)), 3)
            mean = [int(v) for v in crop[:, :, :3][opaque].mean(axis=0)] if n_op else [0, 0, 0]
            page = [bb[0] + x0, bb[1] + y0, bb[0] + x1, bb[1] + y1]
            file = None
            if shown:
                file = "L%03d_%s.png" % (i, slug(layer.name, i))
                Image.fromarray(crop, "RGBA").save(os.path.join(OUT, file))
            rows.append({"index": i, "name": layer.name, "slug": slug(layer.name, i),
                         "dir": "/".join(path), "visible": shown, "file": file,
                         "trim": [x1 - x0, y1 - y0], "page_box": page, "psd_bbox": list(bb),
                         "coverage": cov, "opaque": n_op, "mean_rgb": mean,
                         "page_fill": round(n_op / float(W * H), 4),
                         "kind": "GROUND" if cov > .85 else "element"})
            print("  %-4d %-46s %4dx%-4d at (%-4d,%-4d) cover %.2f rgb %-13s %-7s %s"
                  % (i, label, x1 - x0, y1 - y0, page[0], page[1], cov,
                     ",".join(map(str, mean)), "GROUND" if cov > .85 else "element",
                     "shown" if shown else "HIDDEN"))

    walk(psd, [], 0)

    comp = psd.composite()
    if comp is not None:
        comp.convert("RGBA").save(os.path.join(OUT, "composite-visible.png"))
        print("\ncomposite (visible layers only) -> composite-visible.png")

    with open(os.path.join(OUT, "layers.json"), "w", encoding="utf-8") as fh:
        json.dump({"source": os.path.basename(SRC), "canvas": [W, H], "layers": rows},
                  fh, ensure_ascii=False, indent=1)
    shown_n = sum(1 for r in rows if r.get("visible") and r.get("file"))
    print("%d layers (%d shown, exported) -> %s" % (len(rows), shown_n, OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
