"""Audit every cut piece in the web assets for a stray ground.

A piece is cut from a sheet whose transparent area is transparent.  If a cutter ever
took a JPEG (white ground) or kept the source's colours under a zero alpha, the crop
ends up carrying a white or grey rectangle behind the art, which is exactly what shows
as "a background under the icon" on a dark screen.

This prints, per file: opaque coverage, the share of near-white opaque pixels, and the
fraction of *transparent* pixels that still carry a near-white colour (the quietly
dangerous case -- invisible at alpha 0 in most renderers, but a white fringe wherever
the art is scaled and resampled).

ASCII-only output.
"""
import glob
import os
import sys

from PIL import Image

ROOT = r"D:\shelem\backend\cmd\play\web\assets"


def audit(path):
    im = Image.open(path).convert("RGBA")
    px = im.load()
    w, h = im.size
    step = 1 if w * h <= 200000 else 2
    tot = op = white_op = 0
    transp = white_tr = 0
    for y in range(0, h, step):
        for x in range(0, w, step):
            r, g, b, a = px[x, y]
            tot += 1
            if a == 0:
                transp += 1
                if r > 225 and g > 225 and b > 225:
                    white_tr += 1
            elif a >= 250:
                op += 1
                if r > 235 and g > 235 and b > 235:
                    white_op += 1
    return {
        "transp": 100.0 * transp / max(1, tot),
        "white_op": 100.0 * white_op / max(1, tot),
        "white_tr": 100.0 * white_tr / max(1, transp) if transp else 0.0,
    }


def main():
    bad = []
    files = []
    for ext in ("*.png",):
        files += glob.glob(os.path.join(ROOT, "**", ext), recursive=True)
    print("auditing %d png pieces under %s" % (len(files), ROOT))
    for f in sorted(files):
        s = audit(f)
        rel = os.path.relpath(f, ROOT)
        flag = ""
        if s["white_tr"] > 5:
            flag = "  <-- TRANSPARENT PIXELS CARRY WHITE"
        elif s["white_op"] > 12:
            flag = "  <-- LOTS OF OPAQUE WHITE"
        if flag:
            bad.append((rel, s, flag))
    if not bad:
        print("clean: no piece carries a white or grey ground")
    else:
        for rel, s, flag in bad:
            print("%-34s transp %5.1f%%  white-opaque %5.1f%%  white-under-alpha %5.1f%%%s"
                  % (rel, s["transp"], s["white_op"], s["white_tr"], flag))
    print()
    print("%d of %d pieces flagged" % (len(bad), len(files)))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
