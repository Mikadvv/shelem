"""Extract the pixels of a PSD layer whose tile offsets Pillow reports.

Pillow tells us, per layer, the tile compression (`packbits` = Photoshop's RLE), the
rectangle, and the byte offsets of each channel.  That is everything needed to decode a
channel by hand: read the 2-byte compression word, then the row-length table (one uint16
per row) and the runs.  This does exactly that and writes the layer out as a PNG.

Usage: python tools/psd-rle.py <file.psd> <layer-index> <out.png>

ASCII-only output.
"""
import os
import struct
import sys

from PIL import Image

PATH = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"
IDX = int(sys.argv[2]) if len(sys.argv) > 2 else 0
OUT = sys.argv[3] if len(sys.argv) > 3 else r"D:\shelem\docs\screens\_psd-layer0.png"

CHANNEL_ORDER = {0: "R", 1: "G", 2: "B", -1: "A"}


def unrle_rows(d, at, w, h):
    """Decode one Photoshop packbits channel starting at byte `at`."""
    comp = struct.unpack_from(">H", d, at)[0]
    p = at + 2
    if comp != 1:
        print("   channel compression %d (not RLE) -- reading raw" % comp)
        return d[p:p + w * h].ljust(w * h, b"\0")
    counts = []
    for _ in range(h):
        counts.append(struct.unpack_from(">H", d, p)[0])
        p += 2
    out = bytearray()
    for c in counts:
        src = d[p:p + c]
        p += c
        q = 0
        row = bytearray()
        while len(row) < w and q < len(src):
            k = src[q]; q += 1
            if k == 128:
                continue
            if k < 128:
                take = k + 1
                row += src[q:q + take]; q += take
            else:
                take = 257 - k
                if q < len(src):
                    row += bytes([src[q]]) * take; q += 1
        row += bytes(w)
        out += row[:w]
    return bytes(out[:w * h])


def main():
    d = open(PATH, "rb").read()
    ps = Image.open(PATH)
    layers = ps.layers or []
    layer = layers[IDX]
    name, mode, box = layer[0], layer[1], layer[2]
    tiles = layer[3] if len(layer) > 3 and isinstance(layer[3], list) else []
    print("layer %d %r  box %s  tiles %d" % (IDX, name, box, len(tiles)))
    if not tiles:
        print("no channel data to read")
        return 1
    l, t, r, b = tiles[0].extents
    w, h = r - l, b - t
    print("channel size %dx%d" % (w, h))
    chans = {}
    for tile in tiles:
        key = CHANNEL_ORDER.get({"R": 0, "G": 1, "B": 2, "A": -1}.get(tile.args, 0), 0)
        print("   %s at %d  codec %s" % (tile.args, tile.offset, tile.codec_name))
        chans[key] = unrle_rows(d, tile.offset, w, h)
    zero = bytes(w * h)
    white = bytes([255]) * (w * h)
    im = Image.merge("RGBA", [
        Image.frombytes("L", (w, h), chans.get(0, zero)),
        Image.frombytes("L", (w, h), chans.get(1, zero)),
        Image.frombytes("L", (w, h), chans.get(2, zero)),
        Image.frombytes("L", (w, h), chans.get(-1, white)),
    ])
    im.save(OUT, optimize=True)
    print("wrote %s  %dx%d" % (OUT, im.size[0], im.size[1]))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
