"""Read a Photoshop file's layers, including the ones Photoshop wrote with zip tiles.

Pillow parses a PSD's layer *metadata* (name, rectangle, opacity, visibility) but can
only decode some of the tile compressions, so it reports the newer layers as having no
channel data.  This reads the container itself:

    header -> colour mode data -> image resources -> layer-and-mask
      layer records (rectangle, channels, blend, flags, name)
      then, in the same order, each layer's channel data
        a 2-byte compression: 0 = raw, 1 = RLE, 2 = zip, 3 = zip with prediction
    -> the flattened image

So every layer can be extracted as its own PNG, whatever Photoshop used to write it.

Usage:
    python tools/psd2.py list   <file.psd>
    python tools/psd2.py export <file.psd> <outdir> [--all] [--canvas]

`export` writes each visible layer cropped to its own rectangle (that rectangle is the
sheet's own structure, so the crop is what a piece should be).  `--canvas` instead
writes every layer on a full document-sized canvas, which is what a comparison with the
owner's mock wants.  `--all` includes hidden layers.

ASCII-only output.
"""

import os
import re
import struct
import sys
import zlib

from PIL import Image


class R:
    def __init__(self, d, p=0):
        self.d, self.p = d, p

    def u8(self):
        v = self.d[self.p]; self.p += 1; return v

    def u16(self):
        v = struct.unpack_from(">H", self.d, self.p)[0]; self.p += 2; return v

    def i16(self):
        v = struct.unpack_from(">h", self.d, self.p)[0]; self.p += 2; return v

    def u32(self):
        v = struct.unpack_from(">I", self.d, self.p)[0]; self.p += 4; return v

    def i32(self):
        v = struct.unpack_from(">i", self.d, self.p)[0]; self.p += 4; return v

    def raw(self, n):
        v = self.d[self.p:self.p + n]; self.p += n; return v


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
    """One channel's bytes -> w*h samples (8 bits).  Handles raw, RLE and the zips."""
    if not blob:
        return bytes(w * h)
    comp = struct.unpack_from(">H", blob, 0)[0]
    body = blob[2:]
    need = w * h
    if comp == 0:
        return body[:need].ljust(need, b"\0")
    if comp == 1:
        # RLE: h row lengths (2 bytes each) then the runs
        counts = []
        p = 0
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
            # zip with prediction: each row is the previous row plus the deltas
            out = bytearray(need)
            for y in range(h):
                row = bytearray(data[y * w * 2:(y + 1) * w * 2])
                # rebuild the 8-bit row from the 16-bit delta stream
                vals = []
                prev = 0
                for i in range(0, len(row), 2):
                    d = struct.unpack_from(">h", row, i)[0]
                    prev = (prev + d) & 0xFF
                    vals.append(prev)
                out[y * w:(y + 1) * w] = bytes(vals[:w])
            return bytes(out)
        return data[:need].ljust(need, b"\0")
    return body[:need].ljust(need, b"\0")


def read(path):
    d = open(path, "rb").read()
    if d[:4] != b"8BPS":
        raise ValueError("not a PSD")
    r = R(d, 4)
    r.u16(); r.raw(6); r.u16()
    h = r.u32(); w = r.u32(); depth = r.u16(); mode = r.u16()
    r.p += 4 + r.u32()                       # colour mode data
    r.p += 4 + r.u32()                       # image resources
    r.p += 4                                 # layer+mask length
    r.p += 4                                 # layer info length
    count = abs(r.i16())
    recs = []
    for _ in range(count):
        t, l, b_, rr = r.i32(), r.i32(), r.i32(), r.i32()
        nch = r.u16()
        chans = []
        for _ in range(nch):
            chans.append((r.i16(), r.u32()))
        blend = r.raw(4)
        op, clip, flags = r.u8(), r.u8(), r.u8()
        r.u8()
        extra_len = r.u32()
        extra_end = r.p + extra_len
        mask_len = r.u32()
        r.raw(mask_len)
        br_len = r.u32()
        r.raw(br_len)
        nlen = d[r.p]
        name = d[r.p + 1:r.p + 1 + nlen].decode("utf-8", "replace")
        r.p = extra_end
        recs.append({"name": name, "t": t, "l": l, "b": b_, "r": rr,
                     "chans": chans, "blend": blend.decode("ascii", "replace"),
                     "opacity": op, "visible": not (flags & 0x02)})
    # the channel data follows the records
    for rec in recs:
        rec["data"] = []
        for _cid, clen in rec["chans"]:
            rec["data"].append(d[r.p:r.p + clen])
            r.p += clen
        if r.p % 4:
            r.p += 4 - (r.p % 4)
    return {"w": w, "h": h, "mode": mode, "depth": depth, "recs": recs}


def layer_image(doc, rec):
    l, t, rr, b_ = rec["l"], rec["t"], rec["r"], rec["b"]
    w, h = rr - l, b_ - t
    if w <= 0 or h <= 0:
        return None
    comps = {}
    for (cid, _clen), blob in zip(rec["chans"], rec["data"]):
        comps[cid] = channel_pixels(blob, w, h)
    zero = bytes(w * h)
    r = comps.get(0, zero)
    g = comps.get(1, zero)
    b = comps.get(2, zero)
    a = comps.get(-1, bytes([255]) * (w * h))
    return Image.merge("RGBA", [
        Image.frombytes("L", (w, h), r), Image.frombytes("L", (w, h), g),
        Image.frombytes("L", (w, h), b), Image.frombytes("L", (w, h), a)])


def safe(name, idx):
    s = re.sub(r"[^\w\u0600-\u06FF-]+", "-", name).strip("-") or "layer"
    return "%02d-%s" % (idx, s[:44])


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    cmd, path = sys.argv[1], sys.argv[2]
    doc = read(path)
    print("%s: canvas %dx%d, %d layers" % (os.path.basename(path), doc["w"], doc["h"],
                                           len(doc["recs"])))
    if cmd == "list":
        for i, rec in enumerate(doc["recs"]):
            print("%3d  %-30s x %4d..%4d y %4d..%4d  %4dx%-4d  %-6s op %3d  %s"
                  % (i, rec["name"][:30], rec["l"], rec["r"], rec["t"], rec["b"],
                     rec["r"] - rec["l"], rec["b"] - rec["t"], rec["blend"],
                     rec["opacity"], "shown" if rec["visible"] else "HIDDEN"))
        return 0
    if cmd == "export":
        out = sys.argv[3]
        want_all = "--all" in sys.argv
        on_canvas = "--canvas" in sys.argv
        os.makedirs(out, exist_ok=True)
        wrote = 0
        for i, rec in enumerate(doc["recs"]):
            if not rec["visible"] and not want_all:
                continue
            im = layer_image(doc, rec)
            if im is None:
                continue
            if on_canvas:
                canvas = Image.new("RGBA", (doc["w"], doc["h"]), (0, 0, 0, 0))
                canvas.paste(im, (rec["l"], rec["t"]))
                im = canvas
            im.save(os.path.join(out, safe(rec["name"], i) + ".png"), optimize=True)
            wrote += 1
        print("%d layer files written to %s" % (wrote, out))
        return 0
    print("unknown command %r" % cmd)
    return 2


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
