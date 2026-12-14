"""Count, for each layer of a PSD, whether it actually carries pixels.

Pillow lists every layer, but a layer written without channel data comes back with an
empty tile list -- a rectangle with nothing in it.  This prints the layer's box, its
tile count and the tile offsets, so a file can be judged before anything is taken from
it: layers with tiles can be extracted, layers without cannot.

Usage: python tools/psd-tiles.py <file.psd> [max]

ASCII-only output.
"""
import os
import sys

from PIL import Image

PATH = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"
MAX = int(sys.argv[2]) if len(sys.argv) > 2 else 60


def main():
    ps = Image.open(PATH)
    layers = ps.layers or []
    print("%s  canvas %s  layers %d" % (os.path.basename(PATH), ps.size, len(layers)))
    withpix = 0
    for i, layer in enumerate(layers[:MAX]):
        name = str(layer[0])
        box = layer[2]
        tiles = layer[3] if len(layer) > 3 and isinstance(layer[3], list) else []
        if tiles:
            withpix += 1
        offs = ",".join(str(t.offset) for t in tiles[:4])
        print("%3d  %-34s box %-22s tiles %d  %s"
              % (i, name[:34], str(box), len(tiles), offs))
    print()
    print("layers with pixels: %d of %d" % (withpix, len(layers)))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
