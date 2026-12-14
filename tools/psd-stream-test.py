"""Test: are the layer channels one continuous PackBits stream (no row table)?"""
import os, struct, sys
import numpy as np
from PIL import Image

D = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f"
buf = open(os.path.join(D, "frame.psd"), "rb").read()

def unpackbits_stream(data, expected):
    out = bytearray(); i = 0; n = len(data)
    while i < n and len(out) < expected:
        c = data[i]; i += 1
        if c < 128:
            out += data[i:i + c + 1]; i += c + 1
        elif c > 128:
            if i < n:
                out += bytes([data[i]]) * (257 - c); i += 1
    return bytes(out[:expected]), i

def unpackbits_rows(data, w, h):
    lengths = struct.unpack(">%dH" % h, data[:2 * h])
    out = bytearray(); p = 2 * h
    for r in range(h):
        seg = data[p:p + lengths[r]]
        o, used = unpackbits_stream(seg, w)
        out += o; p += lengths[r]
    return bytes(out[:w * h])

# locate the layer records again (same walk as the probe)
off = 26
ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln
ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln
sec = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
linfo = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
count = struct.unpack(">h", buf[off:off + 2])[0]; off += 2
layers = []
for i in range(abs(count)):
    top, left, bottom, right = struct.unpack(">iiii", buf[off:off + 16]); off += 16
    nch = struct.unpack(">H", buf[off:off + 2])[0]; off += 2
    chans = []
    for _ in range(nch):
        cid, clen = struct.unpack(">hI", buf[off:off + 6]); off += 6
        chans.append((cid, clen))
    off += 8 + 4
    extra = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + extra
    layers.append(dict(b=(left, top, right, bottom), chans=chans))

p = off
for idx, L in enumerate(layers[:3]):
    left, top, right, bottom = L["b"]
    w, h = right - left, bottom - top
    print("\nlayer %d  %dx%d" % (idx, w, h))
    imgs = {}
    for cid, clen in L["chans"]:
        data = buf[p:p + clen]; p += clen
        s, used = unpackbits_stream(data, w * h)
        r = unpackbits_rows(data, w, h)
        sa = np.frombuffer(s.ljust(w * h, b"\0"), np.uint8).reshape(h, w)
        ra = np.frombuffer(r.ljust(w * h, b"\0"), np.uint8).reshape(h, w)
        print("  ch%3d len %8d: stream used %8d/%d  mean %.1f std %.1f | rows mean %.1f std %.1f"
              % (cid, clen, used, clen, sa.mean(), sa.std(), ra.mean(), ra.std()))
        imgs[cid] = (sa, ra)
    rgba_s = np.zeros((h, w, 4), np.uint8); rgba_r = np.zeros((h, w, 4), np.uint8)
    for cid, (sa, ra) in imgs.items():
        if cid in (0, 1, 2):
            rgba_s[:, :, cid] = sa; rgba_r[:, :, cid] = ra
        elif cid == -1:
            rgba_s[:, :, 3] = sa; rgba_r[:, :, 3] = ra
    if -1 not in imgs:
        rgba_s[:, :, 3] = 255; rgba_r[:, :, 3] = 255
    Image.fromarray(rgba_s, "RGBA").save(r"D:\shelem\.psd-new\chan-%d-stream.png" % idx)
    Image.fromarray(rgba_r, "RGBA").save(r"D:\shelem\.psd-new\chan-%d-rows.png" % idx)
    print("  wrote chan-%d-stream.png and chan-%d-rows.png" % (idx, idx))
