#!/usr/bin/env python
"""Side-by-side proof sheet: a live screenshot crop against a design sheet.

    python tools/shot-compare.py --shot live.png --rect 103,0,460,924 \
        --ref  "استایل جدید/mock-gate.jpg" --out docs/screens/cmp-gate.png

The CDP screenshots in this harness draw the page 1:1 with CSS pixels in the
top-left of the canvas, so the element rect you read from the page is exactly
the crop box. The reference sheet is scaled to the crop's width and both are
stacked (reference left, live right) with a hairline gap.
"""
import argparse
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from PIL import Image, ImageDraw


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", required=True)
    ap.add_argument("--rect", required=True, help="x,y,w,h in CSS px")
    ap.add_argument("--ref", required=True)
    ap.add_argument("--refcrop", default=None, help="x,y,w,h inside the reference")
    ap.add_argument("--out", required=True)
    ap.add_argument("--gap", type=int, default=16)
    ap.add_argument("--scale", type=float, default=1.0, help="extra zoom on the pair")
    a = ap.parse_args()

    x, y, w, h = (int(float(v)) for v in a.rect.split(","))
    live = Image.open(a.shot).convert("RGB")
    live_c = live.crop((x, y, x + w, y + h))

    ref = Image.open(a.ref).convert("RGB")
    if a.refcrop:
        rx, ry, rw, rh = (int(float(v)) for v in a.refcrop.split(","))
        ref = ref.crop((rx, ry, rx + rw, ry + rh))
    ref_c = ref.resize((w, int(round(ref.height * w / ref.width))), Image.LANCZOS)

    H = max(live_c.height, ref_c.height)
    gap = a.gap
    out = Image.new("RGB", (w * 2 + gap, H), (8, 8, 10))
    out.paste(ref_c, (0, 0))
    out.paste(live_c, (w + gap, 0))
    d = ImageDraw.Draw(out)
    d.rectangle([w, 0, w + gap - 1, H], fill=(255, 60, 140))
    if a.scale != 1.0:
        out = out.resize((int(out.width * a.scale), int(out.height * a.scale)), Image.LANCZOS)
    out.save(a.out)
    print(f"ref {ref.size} -> {ref_c.size} | live crop {live_c.size} | out {out.size} -> {a.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
