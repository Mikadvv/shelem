"""Crop one band of a phone screenshot and blow it up for inspection.

Usage: python tools/shot-zoom.py <shot.png> <x0> <y0> <x1> <y1> <out.jpg> [scale]
Coordinates are in the capture's own pixels.  ASCII-only output.
"""
import sys
from PIL import Image


def main():
    src, x0, y0, x1, y1, out = sys.argv[1:7]
    scale = float(sys.argv[7]) if len(sys.argv) > 7 else 3.0
    im = Image.open(src).convert("RGB")
    box = (int(x0), int(y0), int(x1), int(y1))
    crop = im.crop(box)
    crop = crop.resize((int(crop.size[0] * scale), int(crop.size[1] * scale)), Image.LANCZOS)
    crop.save(out, quality=94)
    print("%s -> %s  %dx%d (from %s)" % (src.split("\\")[-1], out.split("\\")[-1],
                                         crop.size[0], crop.size[1], box))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
