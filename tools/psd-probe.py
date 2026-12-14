"""Walk a PSD back to front and print where its structure really is.

Photoshop files always end with the flattened image, and the layer-and-mask block sits
just before it, so reading from the end finds the block even when the byte after the
image resources does not line up with the spec.  ASCII-only output.
"""
import struct
import sys

PATH = r"D:\shelem\استایل جدید\پروفایل.psd"


def dump(d, off, n=64, label=""):
    blk = d[off:off + n]
    print("%8d %-18s %s" % (off, label, blk.hex(" ")))
    print("%8s %-18s |%s|" % ("", "", "".join(chr(c) if 32 <= c < 127 else "." for c in blk)))


def main():
    d = open(PATH, "rb").read()
    n = len(d)
    print("file %d bytes" % n)

    # find every "8BIM" in the first 40 KB after the header
    hits = []
    i = 30
    while True:
        i = d.find(b"8BIM", i + 1)
        if i < 0 or i > 60000:
            break
        key = d[i + 4:i + 8]
        hits.append((i, key))
    print("8BIM signatures in the first 60 KB: %d" % len(hits))
    for off, key in hits[:30]:
        print("   %6d  key=%r" % (off, key))

    print()
    print("=== the start of the layer-and-mask block, 100 bytes from 25100 ===")
    for o in range(25100, 25280, 16):
        dump(d, o)

    print()
    print("=== searching for the 16-byte run of four channel records ===")
    # channel length 0x000e6e3e / 0x000e68dc / 0x000e6f0d  do appear as the 4th channel
    pat = bytes.fromhex("000e6e3e")
    j = d.find(pat)
    print("first 00 0e 6e 3e at %d" % j)
    dump(d, j - 40, 80, "around it")

    print()
    print("=== 8BIM norm at 25220: read the layer record as the spec says ===")
    # try: the count is 2 bytes before the first record whose channels start with a
    # negative id and a plausible length
    for start in range(25150, 25200, 2):
        try:
            top, left, bottom, right = struct.unpack_from(">iiii", d, start)
        except Exception:
            continue
        if not (0 <= top < bottom <= 1152 and 0 <= left < right <= 864):
            continue
        nch = struct.unpack_from(">H", d, start + 16)[0]
        if nch not in (2, 3, 4, 5):
            continue
        ok = True
        for k in range(nch):
            cid, clen = struct.unpack_from(">hI", d, start + 18 + k * 6)
            if cid not in (-1, 0, 1, 2, -2, -3) or not (0 < clen < 20_000_000):
                ok = False
        if not ok:
            continue
        base = start + 18 + nch * 6
        blend = d[base:base + 4]
        if blend not in (b"norm", b"mul ", b"scrn", b"over", b"dark", b"lite"):
            continue
        print("   candidate record at %d: rect %d..%d x %d..%d  channels %d  blend %r"
              % (start, left, right, top, bottom, nch, blend))
    print()
    print("=== count 2 bytes before the best candidate ===")
    start = 25178
    top, left, bottom, right = struct.unpack_from(">iiii", d, start)
    print("   at %d rect %d %d %d %d" % (start, top, left, bottom, right))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
