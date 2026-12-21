"""Minimal Photoshop PSD layer reader.

Pillow exposes PSD layers but cannot seek past the composite for this file, so
the layer & mask information section is parsed directly: layer records give the
name, the bounds and the channels, and the channel data is PackBits (RLE) or raw.
"""
import os
import struct
import numpy as np
from PIL import Image


def unpackbits(data, expected):
    out = bytearray()
    i = 0
    n = len(data)
    while i < n and len(out) < expected:
        c = data[i]; i += 1
        if c < 128:
            out += data[i:i + c + 1]; i += c + 1
        elif c > 128:
            if i < n:
                out += bytes([data[i]]) * (257 - c); i += 1
        # c == 128 is a no-op
    return bytes(out[:expected])


def read_psd_layers(path):
    with open(path, "rb") as fh:
        buf = fh.read()
    assert buf[:4] == b"8BPS", "not a PSD"
    ver = struct.unpack(">H", buf[4:6])[0]
    channels = struct.unpack(">H", buf[12:14])[0]
    height, width = struct.unpack(">II", buf[14:22])
    depth, cmode = struct.unpack(">HH", buf[22:26])
    print("PSD v%d %dx%d depth %d mode %d channels %d" % (ver, width, height, depth, cmode, channels))
    off = 26
    ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln            # colour mode data
    ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln            # image resources
    sec = struct.unpack(">I", buf[off:off + 4])[0]; off += 4                # layer & mask info
    end = off + sec
    linfo = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
    lend = off + linfo
    count = struct.unpack(">h", buf[off:off + 2])[0]; off += 2
    n = abs(count)
    print("layer records: %d (first-alpha=%s)" % (n, count < 0))
    layers = []
    for i in range(n):
        top, left, bottom, right = struct.unpack(">iiii", buf[off:off + 16]); off += 16
        nch = struct.unpack(">H", buf[off:off + 2])[0]; off += 2
        chans = []
        for _ in range(nch):
            cid, clen = struct.unpack(">hI", buf[off:off + 6]); off += 6
            chans.append([cid, clen, None])
        sig, key = buf[off:off + 4], buf[off + 4:off + 8]; off += 8
        opacity, clipping, flags, filler = struct.unpack(">BBBB", buf[off:off + 4]); off += 4
        extra = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
        ex_end = off + extra
        mlen = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + mlen
        blen = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + blen
        nlen = buf[off]; off += 1
        name = buf[off:off + nlen].decode("utf-8", "replace"); off += nlen
        off = min(ex_end, off + ((4 - (nlen + 1) % 4) % 4))   # Pascal string padded to 4
        if off < ex_end:                                        # skip extra info blocks
            off = ex_end
        layers.append(dict(name=name, bounds=(left, top, right, bottom), chans=chans,
                           opacity=opacity, flags=flags, key=key))
    # channel image data follows the records *inside* the layer info block
    recs_end = off
    print("records end at %d, layer-info block ends at %d (delta %d)" % (recs_end, lend, lend - recs_end))
    # channel image data
    for L in layers:
        left, top, right, bottom = L["bounds"]
        w, h = right - left, bottom - top
        px = {}
        for ch in L["chans"]:
            cid, clen = ch[0], ch[1]
            data = buf[off:off + clen]; off += clen
            if clen == 0 or w == 0 or h == 0:
                px[cid] = np.zeros((max(h, 1), max(w, 1)), np.uint8); continue
            # Photoshop writes each layer channel as ONE continuous PackBits
            # stream (no per-row length table); keep the row-wise layout and raw
            # as fallbacks, whichever fills the channel best.
            best = unpackbits(data, w * h)
            if len(best) < w * h and clen >= 2 * h:
                try:
                    lengths = struct.unpack(">%dH" % h, data[:2 * h])
                    if sum(lengths) == clen - 2 * h:
                        out = bytearray(); p = 2 * h
                        for r in range(h):
                            out += unpackbits(data[p:p + lengths[r]], w)
                            p += lengths[r]
                        if len(out) > len(best):
                            best = bytes(out)
                except Exception:
                    pass
            if len(best) < w * h and clen >= w * h:
                best = bytes(data[:w * h])
            arr = np.frombuffer(bytes(best).ljust(w * h, b"\0"), np.uint8).reshape(h, w)
            px[cid] = arr
        img = np.zeros((max(h, 1), max(w, 1), 4), np.uint8)
        for cid, arr in px.items():
            if cid in (0, 1, 2):
                img[:, :, cid] = arr
            elif cid == -1:
                img[:, :, 3] = arr
        if -1 not in px and L["chans"]:
            img[:, :, 3] = 255
        L["image"] = Image.fromarray(img, "RGBA")
        L["offset"] = (left, top)
    return layers, (width, height)


if __name__ == "__main__":
    D = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f"
    OUT = "D:\\shelem\\.psd-new\\frame-layers"
    os.makedirs(OUT, exist_ok=True)
    layers, size = read_psd_layers(os.path.join(D, "frame.psd"))
    print("\n%-3s %-30s %-22s %-8s %s" % ("#", "name", "bounds", "opacity", "alpha bbox"))
    for i, L in enumerate(layers):
        a = np.asarray(L["image"])[:, :, 3]
        bb = None
        ys, xs = np.where(a > 8)
        if len(ys):
            bb = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))
        print("%-3d %-30s %-22s %-8d %s" % (i, L["name"][:30], str(L["bounds"]), L["opacity"], bb))
        L["image"].save(os.path.join(OUT, "%02d_%s.png" % (i, "".join(ch if ch.isalnum() or ch in "-_ " else "_" for ch in L["name"])[:40])))
    print("\nwrote", len(layers), "layer PNGs to", OUT)
