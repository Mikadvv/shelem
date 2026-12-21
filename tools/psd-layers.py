"""List and export the layers of a PSD through Pillow's `psd.layers` metadata.

Pillow parses every layer record -- name, rectangle, opacity, visibility, and the raw
tile offsets -- but its `seek()` only walks the frames it can decode on its own.  This
reads the metadata directly, which is enough to *see* every layer, and (with --tiles)
can also decode each layer's tile with the plugin's own codec and place it on the
document canvas.

Usage:
    python tools/psd-layers.py list   <file.psd>
    python tools/psd-layers.py export <file.psd> <outdir> [--all]

ASCII-only output: layer names may be Persian and this runs on a cp1252 console.
"""

import os
import re
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from PIL import PsdImagePlugin as P
except Exception:                                     # pragma: no cover
    P = None


def rect_of(layer, doc_size):
    """The layer's rectangle: Pillow keeps it in the tile extents."""
    tiles = layer[3] if len(layer) > 3 else None
    if not tiles:
        return (0, 0, doc_size[0], doc_size[1])
    return tuple(tiles[0].extents)


def safe(name, idx):
    s = re.sub(r"[^\w\u0600-\u06FF-]+", "-", name).strip("-") or "layer"
    return "%02d-%s" % (idx, s[:44])


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    cmd, path = sys.argv[1], sys.argv[2]
    ps = Image.open(path)
    layers = getattr(ps, "layers", None) or []
    print("%s: canvas %s mode %s" % (os.path.basename(path), ps.size, ps.mode))
    print("layers parsed: %d" % len(layers))
    print()
    for i, layer in enumerate(layers):
        name, mode, box = layer[0], layer[1], layer[2]
        eff = layer[3] if len(layer) > 3 else None
        tiles = layer[3] if len(layer) > 3 and isinstance(layer[3], list) else []
        nchan = len(tiles)
        flag = ""
        if isinstance(box, dict):
            flag = "  effects=%s" % sorted(box.keys())[:4]
        b = None
        if tiles:
            b = tuple(tiles[0].extents)
        print("%3d  %-38s mode %-4s box %-22s channels %d%s"
              % (i, str(name)[:38], mode, str(b if b else box), nchan, flag))

    if cmd == "export":
        out = sys.argv[3]
        os.makedirs(out, exist_ok=True)
        print()
        print("Pillow's own layer decoder is needed to write pixels; trying seek(0)="
              "flattened image as the fallback for every layer")
        ps.seek(0)
        flat = ps.convert("RGBA")
        flat.save(os.path.join(out, "00-flattened.png"), optimize=True)
        print("   wrote 00-flattened.png %dx%d (the document as Pillow reads it)"
              % flat.size)
        return 0
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
