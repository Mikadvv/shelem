"""Show exactly what Pillow has for every layer of a PSD.

Pillow reads the layer records during `open()`, so the information is already in memory;
this only prints it, including whether a layer's tiles carry decodable channel data or
arrived as a bare `(name, mode, box)` row with nothing to decode.

ASCII-only output.
"""
import os
import sys

from PIL import Image

PATH = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"


def main():
    ps = Image.open(PATH)
    layers = ps.layers or []
    print("%s  canvas %s  mode %s" % (os.path.basename(PATH), ps.size, ps.mode))
    print("n_frames = %s   layers = %d" % (getattr(ps, "n_frames", "?"), len(layers)))
    print()
    kinds = {}
    for i, layer in enumerate(layers):
        print("--- layer %d: type %s, len %d" % (i, type(layer).__name__, len(layer)))
        for j, part in enumerate(layer):
            if j == 3 and isinstance(part, list):
                print("      [3] tiles: %d" % len(part))
                for tile in part[:6]:
                    print("            %r" % (tile,))
            elif isinstance(part, list):
                print("      [%d] list of %d: %r" % (j, len(part), part[:2]))
            else:
                print("      [%d] %r" % (j, part))
        kinds[len(layer)] = kinds.get(len(layer), 0) + 1
        if i >= 3:
            print("      ... (stopping the detail here; %d more layers)" % (len(layers) - 4))
            break
    print()
    print("layer tuple shapes: %s" % kinds)
    print()
    print("full first layer, verbatim:")
    print(repr(layers[0])[:400])
    print()
    print("full second layer, verbatim:")
    print(repr(layers[1])[:400] if len(layers) > 1 else "none")
    print()
    print("does frame 0 decode?")
    try:
        ps.seek(0)
        print("   yes:", ps.convert("RGBA").size)
    except Exception as exc:
        print("   no:", exc)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
