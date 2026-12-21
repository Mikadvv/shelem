"""List and export the layers of a Photoshop file, with no third-party PSD library.

A PSD is a small, well-documented binary container, so this reads it directly:

    header (26 bytes) -> colour mode data -> image resources
    -> layer and mask information (the layer records, then every layer's channel data)
    -> the flattened image

Each layer record gives its own rectangle inside the document, its name, its blend mode,
its opacity and where its channel data sits.  Channels are stored either raw or packed
with the RLE that Photoshop uses.  This reads both, composites nothing (a layer may be
hidden), and writes each layer out as its own PNG so the pieces of the screen can be
taken from the file the owner drew them in.

Usage:
    python tools/psd.py list   <file.psd>
    python tools/psd.py export <file.psd> <outdir> [--all]

`list` prints name / rectangle / colour mode / opacity / visibility for every layer.
`export` writes the visible layers (or all of them with --all) as <nn>-<name>.png.

ASCII-only output: this runs on a cp1252 console and the layer names are Persian.
"""

import os
import re
import struct
import sys

from PIL import Image

# Photoshop blend-mode keys we are likely to meet, for the listing only.
BLENDS = {
    b"norm": "normal", b"diss": "dissolve", b"dark": "darken", b"mul ": "multiply",
    b"idiv": "color burn", b"lbrn": "linear burn", b"dkCl": "darker color",
    b"lite": "lighten", b"scrn": "screen", b"div ": "color dodge", b"lddg": "linear dodge",
    b"lgCl": "lighter color", b"over": "overlay", b"sLit": "soft light",
    b"hLit": "hard light", b"vLit": "vivid light", b"lLit": "linear light",
    b"pLit": "pin light", b"hMix": "hard mix", b"diff": "difference",
    b"smud": "exclusion", b"fsub": "subtract", b"fdiv": "divide", b"hue ": "hue",
    b"sat ": "saturation", b"colr": "color", b"lum ": "luminosity",
    b"pass": "pass through", b"smrt": "smart object",
}

MODE_CHANNELS = {0: 1, 1: 1, 2: 3, 3: 1, 4: 4, 7: 3, 8: 1, 9: 4}


class Reader:
    def __init__(self, data):
        self.d = data
        self.p = 0

    def u8(self):
        v = self.d[self.p]
        self.p += 1
        return v

    def u16(self):
        v = struct.unpack_from(">H", self.d, self.p)[0]
        self.p += 2
        return v

    def i16(self):
        v = struct.unpack_from(">h", self.d, self.p)[0]
        self.p += 2
        return v

    def u32(self):
        v = struct.unpack_from(">I", self.d, self.p)[0]
        self.p += 4
        return v

    def i32(self):
        v = struct.unpack_from(">i", self.d, self.p)[0]
        self.p += 4
        return v

    def raw(self, n):
        v = self.d[self.p:self.p + n]
        self.p += n
        return v


def pascal_name(raw):
    """A PSD layer name: length byte, bytes, padded to a multiple of four."""
    n = raw[0]
    return raw[1:1 + n].decode("utf-8", "replace")


def read_psd(path):
    data = open(path, "rb").read()
    r = Reader(data)
    sig = r.raw(4)
    if sig != b"8BPS":
        raise ValueError("not a Photoshop file (signature %r)" % sig)
    version = r.u16()
    r.raw(6)                      # reserved
    channels = r.u16()
    height = r.u32()
    width = r.u32()
    depth = r.u16()
    mode = r.u16()

    r.raw(r.u32())                # colour mode data
    r.raw(r.u32())                # image resources

    lm_len = r.u32()
    lm_end = r.p + lm_len
    layers_len = r.u32()
    rec = r.p
    count = r.i16()
    if count < 0 or count > 400:      # not a layer count: the file has no layer records
        print("note: layer info length is %d, layer count would be %d -> treating the "
              "section as empty" % (layers_len, count))
        # skip the whole layer-and-mask section and try the global layer mask block
        r.p = lm_end
        if lm_end < len(data):
            gmask = r.u32()
            r.raw(gmask)
        print("note: stopped at offset %d of %d bytes" % (r.p, len(data)))
        return {"w": width, "h": height, "mode": mode, "depth": depth,
                "channels": channels, "records": [], "data": data}
    if count < 0:                 # a negative count means the first alpha channel is merged
        count = -count
    records = []
    for _ in range(count):
        top, left, bottom, right = r.i32(), r.i32(), r.i32(), r.i32()
        nch = r.u16()
        chans = []
        for _ in range(nch):
            cid = r.i16()
            clen = r.u32()
            chans.append((cid, clen))
        blend = r.raw(4)
        opacity = r.u8()
        clipping = r.u8()
        flags = r.u8()
        r.u8()                    # filler
        extra_len = r.u32()
        extra_end = r.p + extra_len
        mask_len = r.u32()
        r.raw(mask_len)
        blend_ranges_len = r.u32()
        r.raw(blend_ranges_len)
        # the pascal string that carries the layer's name starts here
        start = r.p
        n = data[start]
        name = data[start + 1:start + 1 + n].decode("utf-8", "replace")
        r.p = extra_end
        records.append({
            "name": name, "rect": [left, top, right, bottom],
            "w": right - left, "h": bottom - top, "chans": chans,
            "blend": BLENDS.get(blend, blend.decode("ascii", "replace")),
            "opacity": opacity, "visible": not (flags & 0x02), "flags": flags,
            "channels": channels,
        })

    # every layer's channel data follows the records, in the same order
    for rec in records:
        for cid, clen in rec["chans"]:
            rec.setdefault("data", []).append(r.raw(clen))
        while r.p % 4:
            r.p += 1
    return {"w": width, "h": height, "mode": mode, "depth": depth,
            "channels": channels, "records": records, "data": data}


def decode_channel(blob, w, h, depth):
    """One channel -> bytes of one sample per pixel."""
    if depth == 8:
        if len(blob) >= 2 and blob[0] == 0 and blob[1] == 0:
            return _unrle(blob[2:], w, h)
        if len(blob) >= 3 and blob[0] == 0 and blob[1] == 1:
            return _unrle16(blob[2:], w, h)
        return blob[:w * h]
    if depth == 16:
        if len(blob) >= 2 and blob[0] == 0 and blob[1] == 0:
            v = _unrle(blob[2:], w, h)
            return bytes(v)
        return blob[:w * h * 2:2]
    raise ValueError("unsupported depth %d" % depth)


def _unrle(src, w, h):
    out = bytearray()
    p = 0
    n = len(src)
    need = w * h
    while len(out) < need and p < n:
        k = src[p]
        p += 1
        if k == 128:
            continue
        if k < 128:
            take = k + 1
            out += src[p:p + take]
            p += take
        else:
            take = 257 - k
            if p < n:
                out += bytes([src[p]]) * take
                p += 1
    if len(out) < need:
        out += bytes(need - len(out))
    return bytes(out[:need])


def _unrle16(src, w, h):
    """16-bit RLE: the row lengths come first, and the runs are the same as 8-bit."""
    rows = h
    counts = []
    p = 0
    for _ in range(rows):
        counts.append(struct.unpack_from(">H", src, p)[0])
        p += 2
    out = bytearray()
    for c in counts:
        out += _unrle(src[p:p + c], w, 1)
        p += c
    return bytes(out[:w * h])


def layer_image(doc, rec):
    l, t, rr, bb = rec["rect"]
    w, h = rec["w"], rec["h"]
    if w <= 0 or h <= 0:
        return None
    depth = doc["depth"]
    chans = {}
    for (cid, _clen), blob in zip(rec["chans"], rec["data"]):
        chans[cid] = decode_channel(blob, w, h, depth)
    if depth == 16:
        comp = lambda b: bytes(b)          # already reduced to 8 bits
    else:
        comp = lambda b: b
    mode = doc["mode"]
    if mode not in (2, 3, 4):
        # not RGB: give a grey picture so the shape is still visible
        grey = chans.get(0) or bytes(w * h)
        return Image.frombytes("L", (w, h), comp(grey)).convert("RGBA")
    r = comp(chans.get(0) or bytes(w * h))
    g = comp(chans.get(1) or bytes(w * h))
    b = comp(chans.get(2) or bytes(w * h))
    a = comp(chans.get(-1) or bytes([255]) * (w * h))
    return Image.merge("RGBA", [
        Image.frombytes("L", (w, h), r),
        Image.frombytes("L", (w, h), g),
        Image.frombytes("L", (w, h), b),
        Image.frombytes("L", (w, h), a),
    ])


def safe(name, idx):
    s = re.sub(r"[^\w\u0600-\u06FF-]+", "-", name).strip("-") or "layer"
    return "%02d-%s" % (idx, s[:48])


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    cmd, path = sys.argv[1], sys.argv[2]
    doc = read_psd(path)
    print("document %dx%d, mode %d, depth %d, %d layers"
          % (doc["w"], doc["h"], doc["mode"], doc["depth"], len(doc["records"])))
    if cmd == "list":
        for i, rec in enumerate(doc["records"]):
            l, t, rr, bb = rec["rect"]
            print("%3d  %-42s x %4d..%4d y %4d..%4d  %4dx%-4d  %-14s op %3d  %s"
                  % (i, rec["name"][:42], l, rr, t, bb, rec["w"], rec["h"],
                     rec["blend"], rec["opacity"], "shown" if rec["visible"] else "HIDDEN"))
        return 0
    if cmd == "export":
        out = sys.argv[3]
        want_all = "--all" in sys.argv
        os.makedirs(out, exist_ok=True)
        written = 0
        for i, rec in enumerate(doc["records"]):
            if not rec["visible"] and not want_all:
                continue
            im = layer_image(doc, rec)
            if im is None:
                continue
            name = safe(rec["name"], i) + ".png"
            im.save(os.path.join(out, name), optimize=True)
            written += 1
            print("   %-52s %4dx%-4d  %s" % (name, im.size[0], im.size[1],
                                             "shown" if rec["visible"] else "hidden"))
        print("%d layers written to %s" % (written, out))
        return 0
    print("unknown command %r" % cmd)
    return 2


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    sys.exit(main())
