"""Decode the prologue of a PSD's layer-info block, value by value.

After the layer-and-mask length and the layer-info length, Photoshop writes the layer
count and then the records.  When the bytes there do not look like a count, something in
the prologue is a different size than the spec -- so this prints each field the spec
promises, one line per read, until the values stop making sense.  That shows exactly
which read is wrong.

ASCII-only output.
"""
import struct
import sys

PATH = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"


def main():
    d = open(PATH, "rb").read()
    print("file %d bytes" % len(d))
    print()

    # find the first plain layer name and work backwards from it
    i = d.find(b"Layer 1\x00")
    print("first 'Layer 1' ascii name at %d" % i)
    print("bytes before it (64):")
    print("   " + d[i - 64:i].hex(" "))
    print("   " + "".join(chr(c) if 32 <= c < 127 else "." for c in d[i - 64:i]))
    print()

    # the record that ends at that name: walk back over the mask/blend blocks
    # name is a Pascal string, so it starts one byte before
    name_at = i - 1
    print("name field starts at %d (length byte %d)" % (name_at, d[name_at]))
    # before the name: uint32 blend-ranges length + data
    p = name_at
    brl = struct.unpack_from(">I", d, p - 4)[0]
    print("blend-ranges length just before it: %d  (%s)"
          % (brl, d[p - 4:p].hex(" ")))
    p = p - 4 - brl
    ml = struct.unpack_from(">I", d, p - 4)[0]
    print("mask length before that: %d  (%s)" % (ml, d[p - 4:p].hex(" ")))
    p = p - 4 - ml
    print("bytes at the extra-data start (%d): %s" % (p, d[p:p + 24].hex(" ")))
    extra = struct.unpack_from(">I", d, p - 4)[0]
    print("extra length: %d" % extra)
    q = p - 12
    print("blend + op + clip + flags + filler at %d: %s" % (q, d[q:q + 8].hex(" ")))
    print("   blend %r opacity %d clip %d flags 0x%02x"
          % (d[q:q + 4], d[q + 4], d[q + 5], d[q + 6]))
    q -= 6
    nch = struct.unpack_from(">h", d, q)[0]
    print("channel count just before blend: %d (%s)" % (nch, d[q:q + 2].hex(" ")))
    if 1 <= nch <= 8:
        q -= 6 * nch
        print("channel list at %d:" % q)
        for k in range(nch):
            cid, clen = struct.unpack_from(">hI", d, q + k * 6)
            print("   id %4d  %8d bytes" % (cid, clen))
        rect_at = q - 16
        top, left, bottom, right = struct.unpack_from(">iiii", d, rect_at)
        print("rectangle at %d: %d %d %d %d  (%dx%d)"
              % (rect_at, top, left, bottom, right, right - left, bottom - top))
        print("layer count would be at %d: %s (i16 = %d)"
              % (rect_at - 2, d[rect_at - 2:rect_at].hex(" "),
                 struct.unpack_from(">h", d, rect_at - 2)[0]))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
