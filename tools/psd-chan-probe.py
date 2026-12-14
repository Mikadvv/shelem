"""What are the layer channel bytes really?  RLE, raw or zlib?"""
import os, struct, zlib, sys
sys.path.insert(0, "D:\\shelem\\tools")

D = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f"
buf = open(os.path.join(D, "frame.psd"), "rb").read()
print("file size", len(buf))

off = 26
ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln
ln = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + ln
sec = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
print("layer&mask section:", sec, "bytes at", off)
linfo = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
linfo_off = off
count = struct.unpack(">h", buf[off:off + 2])[0]; off += 2
n = abs(count)
layers = []
for i in range(n):
    top, left, bottom, right = struct.unpack(">iiii", buf[off:off + 16]); off += 16
    nch = struct.unpack(">H", buf[off:off + 2])[0]; off += 2
    chans = []
    for _ in range(nch):
        cid, clen = struct.unpack(">hI", buf[off:off + 6]); off += 6
        chans.append((cid, clen))
    sig, key = buf[off:off + 4], buf[off + 4:off + 8]; off += 8
    opacity, clipping, flags, filler = struct.unpack(">BBBB", buf[off:off + 4]); off += 4
    extra = struct.unpack(">I", buf[off:off + 4])[0]; off += 4
    ex_end = off + extra
    mlen = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + mlen
    blen = struct.unpack(">I", buf[off:off + 4])[0]; off += 4 + blen
    nlen = buf[off]; off += 1
    name = buf[off:off + nlen].decode("utf-8", "replace"); off += nlen
    off = ex_end
    layers.append(dict(name=name, b=(left, top, right, bottom), chans=chans, flags=flags, key=key, extra=extra))

print("records end at", off, " block ends at", linfo_off + linfo)
p = off
for i, L in enumerate(layers):
    left, top, right, bottom = L["b"]
    w, h = right - left, bottom - top
    rh = []
    for cid, clen in L["chans"]:
        data = buf[p:p + clen]
        head = data[:6].hex()
        verdicts = []
        if clen == w * h: verdicts.append("raw")
        if clen >= 2 * h:
            lengths = struct.unpack(">%dH" % h, data[:2 * h])
            if sum(lengths) == clen - 2 * h: verdicts.append("rle-ok")
            else: verdicts.append("rle-sum=%d want %d" % (sum(lengths), clen - 2 * h))
        try:
            z = zlib.decompress(data)
            verdicts.append("zlib->%d (want %d)" % (len(z), w * h))
        except Exception:
            verdicts.append("zlib-x")
        head2 = " ".join(verdicts)
        rh.append("ch%3d len %8d w*h %8d 2h %5d  %s  head %s" % (cid, clen, w * h, 2 * h, head2, head))
        p += clen
    print("\n%2d %-28s %-22s flags %d" % (i, L["name"][:28], str(L["b"]), L["flags"]))
    for r in rh:
        print("     " + r)
    if i >= 3:
        print("\n... stopping after 4 layers")
        break
