"""Open the owner's layered profile PSD and report (or export) every layer.

Uses psd_tools, which reads the whole layer tree the way Photoshop wrote it, including
the tiles Photoshop compresses in ways Pillow skips.  Prints each layer's name, kind,
rectangle, opacity and visibility; `--export` also writes every pixel layer as its own
PNG (cropped to its own rectangle) and a composite of the document.

Usage:
    python tools/psd-profile.py                      (list)
    python tools/psd-profile.py --export <outdir>    (list + export)
    python tools/psd-profile.py --export <outdir> --all

ASCII-only output: the layer names are Persian.
"""

import os
import re
import sys

from PIL import Image
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"


def safe(name, idx):
    s = re.sub(r"[^\w\u0600-\u06FF-]+", "-", str(name)).strip("-") or "layer"
    return "%02d-%s" % (idx, s[:44])


def walk(node, depth=0, out=None):
    """Every layer under `node`, in Photoshop's own order."""
    out = out if out is not None else []
    for layer in node:
        out.append((depth, layer))
        if layer.is_group():
            walk(layer, depth + 1, out)
    return out


def main():
    args = sys.argv[1:]
    export = None
    if "--export" in args:
        export = args[args.index("--export") + 1]
    want_all = "--all" in args

    psd = PSDImage.open(PSD)
    print("canvas %dx%d, mode %s, %d top-level layers"
          % (psd.width, psd.height, psd.color_mode, len(list(psd))))
    flat = walk(psd)
    print("layers including groups: %d" % len(flat))
    print()

    if export:
        os.makedirs(export, exist_ok=True)

    written = 0
    for i, (depth, layer) in enumerate(flat):
        box = layer.bbox
        w = (box[2] - box[0]) if box else 0
        h = (box[3] - box[1]) if box else 0
        kind = layer.kind
        mark = " " * depth
        print("%3d  %s%-30s %-11s box %-22s %4dx%-4d op %3d %s"
              % (i, mark, str(layer.name)[:30], kind, str(box), w, h,
                 int(layer.opacity), "shown" if layer.visible else "HIDDEN"))
        if not export or kind not in ("pixel", "smartobject"):
            continue
        if not layer.visible and not want_all:
            continue
        try:
            img = layer.composite(viewport=(0, 0, psd.width, psd.height))
        except Exception as exc:
            print("        !! could not composite: %s" % exc)
            continue
        if img is None:
            print("        !! composite returned nothing")
            continue
        img = img.convert("RGBA")
        if box and w and h:
            img = img.crop(box)
        img.save(os.path.join(export, safe(layer.name, i) + ".png"), optimize=True)
        written += 1

    if export:
        comp = psd.composite()
        if comp is not None:
            comp.convert("RGBA").save(os.path.join(export, "_composite.png"),
                                      optimize=True)
            print()
            print("composite %dx%d written" % comp.size)
        print("%d layer files written to %s" % (written, export))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
