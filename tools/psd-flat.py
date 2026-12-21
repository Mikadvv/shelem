"""Flatten a PSD's composite image to PNG.

The owner's sheets are Photoshop files; the app has to match the composite, so
this reads the composite section (the pixels PS shows when the file is opened
with every layer visible) and writes them out as a PNG we can look at.

Usage: python tools/psd-flat.py <in.psd> <out.png>
"""
import struct
import sys

from PIL import Image


def unpack_bits(src):
    out = bytearray()
    i = 0
    n = len(src)
    while i < n:
        b = src[i]
        i += 1
        if b < 128:
            out += src[i:i + b + 1]
            i += b + 1
        elif b > 128:
            if i >= n:
                break
            out += bytes([src[i]]) * (257 - b)
            i += 1
    return out


def flat(path):
    with open(path, "rb") as f:
        assert f.read(4) == b"8BPS", "not a PSD"
        struct.unpack(">H", f.read(2))[0]
        f.read(6)
        ch, h, w = struct.unpack(">HII", f.read(10))
        depth, mode = struct.unpack(">HH", f.read(4))
        if depth != 8 or mode not in (3, 4):
            raise SystemExit(f"depth={depth} mode={mode}: only 8-bit RGB is read")
        f.read(struct.unpack(">I", f.read(4))[0])          # colour mode data
        f.read(struct.unpack(">I", f.read(4))[0])          # image resources
        f.read(struct.unpack(">I", f.read(4))[0])          # layer & mask info
        comp = struct.unpack(">H", f.read(2))[0]
        plane = w * h
        chans = []
        for ci in range(ch):
            print("chan", ci, "at", f.tell(), flush=True)
            if comp == 0:
                chans.append(f.read(plane))
                continue
            if comp != 1:
                raise SystemExit(f"compression {comp} unsupported")
            # PackBits: one row-count table per channel, each h entries of 2 bytes
            counts = struct.unpack(">%dH" % h, f.read(2 * h))
            raw = bytearray()
            for c in counts:
                raw += unpack_bits(f.read(c))
            chans.append(bytes(raw[:plane]))
    if ch == 3:
        return Image.merge("RGB", [Image.frombytes("L", (w, h), c) for c in chans])
    return Image.merge("RGBA", [Image.frombytes("L", (w, h), c) for c in chans])


if __name__ == "__main__":
    img = flat(sys.argv[1])
    img.save(sys.argv[2])
    print(img.size, img.mode)
