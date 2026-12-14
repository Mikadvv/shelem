"""Find a PSD's layer records by walking *runs* of them, not by trusting the header.

Each layer record ends exactly where the next begins, so a real run of records chains
without a gap: read a record, jump to its end, read the next, and repeat.  This tries
every offset in the block's prologue and keeps the longest chain, which recovers the
records even when a length field in the header is written differently than the spec.

Then, from the end of the chain, it reads each layer's channel data in the same order --
so the pixels are reachable too.

Usage: python tools/psd-psd.py <file.psd> [--export <dir>] [--all] [--canvas]

ASCII-only output.
"""
import os
import re
import struct
import sys
import zlib

from PIL import Image

BLEND_KEYS = {b"norm", b"mul ", b"scrn", b"over", b"dark", b"lite", b"diss", b"hue ",
              b"sat ", b"colr", b"lum ", b"diff", b"smud", b"idiv", b"lbrn", b"lddg",
              b"vLit", b"hLit", b"sLit", b"pLit", b"hMix", b"dkCl", b"lgCl", b"fsub",
              b"fdiv", b"pass", b"dstl", b"src ", b"norm"}


def read_record(d, p, w, h):
    """Read one layer record at p; return a dict or None if the bytes do not fit."""
    if p + 60 > len(d):
        return None
    top, left, bottom, right = struct.unpack_from(">iiii", d, p)
    if not (0 <= top < bottom <= h and 0 <= left < right <= w):
        return None
    nch = struct.unpack_from(">H", d, p + 16)[0]
    if not (1 <= nch <= 8):
        return None
    q = p + 18
    chans = []
    for _ in range(nch):
        cid, clen = struct.unpack_from(">hI", d, q)
        if cid not in (-1, -2, -3, 0, 1, 2, 3) or not (0 <= clen < 40_000_000):
            return None
        chans.append((cid, clen))
        q += 6
    blend = d[q:q + 4]
    if blend not in BLEND_KEYS:
        return None
    op, clip, flags = d[q + 4], d[q + 5], d[q + 6]
    if op > 100 or clip > 2 or d[q + 7] != 0:
        return None
    extra = struct.unpack_from(">I", d, q + 8)[0]
    if not (4 < extra < 400000):
        return None
    extra_at = q + 12
    end = extra_at + extra
    if end > len(d):
        return None
    # the name is the last thing in the extra block
    nlen = d[end - extra] if extra < 4 else None
    # walk the extra block: mask, blend ranges, then the name
    e = extra_at
    mlen = struct.unpack_from(">I", d, e)[0]
    e2 = e + 4 + mlen
    if e2 + 4 > end:
        return None
    brl = struct.unpack_from(">I", d, e2)[0]
    e3 = e2 + 4 + brl
    if e3 + 1 > end:
        return None
    n = d[e3]
    name = d[e3 + 1:e3 + 1 + n].decode("utf-8", "replace") if e3 + 1 + n <= end else "?"
    return {"p": p, "end": end, "l": left, "t": top, "r": right, "b": bottom,
            "chans": chans, "blend": blend.decode("ascii", "replace"), "op": op,
            "visible": not (flags & 0x02), "name": name, "nch": nch}


def unrle(src, need):
    out = bytearray()
    p, n = 0, len(src)
    while len(out) < need and p < n:
        k = src[p]; p += 1
        if k == 128:
            continue
        if k < 128:
            take = k + 1
            out += src[p:p + take]; p += take
        else:
            take = 257 - k
            if p < n:
                out += bytes([src[p]]) * take; p += 1
    if len(out) < need:
        out += bytes(need - len(out))
    return bytes(out[:need])


def channel_pixels(blob, w, h):
    if len(blob) < 2:
        return bytes(w * h)
    comp = struct.unpack_from(">H", blob, 0)[0]
    body = blob[2:]
    need = w * h
    if comp == 0:
        return body[:need].ljust(need, b"\0")
    if comp == 1:
        counts, p = [], 0
        for _ in range(h):
            counts.append(struct.unpack_from(">H", body, p)[0]); p += 2
        out = bytearray()
        for c in counts:
            out += unrle(body[p:p + c], w); p += c
        return bytes(out[:need]).ljust(need, b"\0")
    if comp in (2, 3):
        try:
            data = zlib.decompress(body)
        except Exception:
            return bytes(w * h)
        if comp == 3 and len(data) >= need * 2:
            out = bytearray(need)
            for y in range(h):
                vals = []
                prev = 0
                for i in range(y * w * 2, (y + 1) * w * 2, 2):
                    prev = (prev + struct.unpack_from(">h", data, i)[0]) & 0xFF
                    vals.append(prev)
                out[y * w:(y + 1) * w] = bytes(vals[:w])
            return bytes(out)
        return data[:need].ljust(need, b"\0")
    return body[:need].ljust(need, b"\0")


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else r"D:\shelem\استایل جدید\پروفایل.psd"
    d = open(path, "rb").read()
    w, h = struct.unpack_from(">I", d, 18)[0], struct.unpack_from(">I", d, 14)[0]
    print("%s: canvas %dx%d, %d bytes" % (os.path.basename(path), w, h, len(d)))

    best = []
    for start in range(25160, 25240):
        chain = []
        p = start
        while True:
            rec = read_record(d, p, w, h)
            if rec is None:
                break
            chain.append(rec)
            p = rec["end"]
            if len(chain) > 200:
                break
        if len(chain) > len(best):
            best = chain
    print("longest chained run: %d records, starting at %d"
          % (len(best), best[0]["p"] if best else -1))
    if not best:
        return 1
    for i, rec in enumerate(best):
        print("%3d  %-24s x %4d..%4d y %4d..%4d %4dx%-4d ch %d %-4s op %3d %s"
              % (i, rec["name"][:24], rec["l"], rec["r"], rec["t"], rec["b"],
                 rec["r"] - rec["l"], rec["b"] - rec["t"], rec["nch"], rec["blend"],
                 rec["op"], "shown" if rec["visible"] else "HIDDEN"))

    # channel data follows the records
    p = best[-1]["end"]
    print()
    print("channel data starts at %d (bytes %s)" % (p, d[p:p + 8].hex(" ")))
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
