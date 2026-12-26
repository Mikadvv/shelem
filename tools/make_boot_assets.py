"""Generate the lightweight boot-screen assets:

  * public/assets/brand/tjoker-coin-64.png  - tiny coin icon used on top of the
    joker player card inside the loading mini-game (small file size);
  * public/assets/ui-k/fp-tap.png           - stylised gold fingerprint used on
    the empty TAP box below the mini-game arena.

Run:  python tools/make_boot_assets.py
"""
from __future__ import annotations

import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_COIN = r"D:\shelem\Tjoker assets\TJOKER official coin.png"
OUT_COIN = os.path.join(ROOT, "public", "assets", "brand", "tjoker-coin-64.png")
OUT_FP = os.path.join(ROOT, "public", "assets", "ui-k", "fp-tap.png")


def make_coin() -> None:
    img = Image.open(SRC_COIN).convert("RGBA")
    # trim transparent borders so the coin fills the small icon
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    side = max(img.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2), img)
    small = canvas.resize((64, 64), Image.LANCZOS)
    small.save(OUT_COIN, "PNG", optimize=True)
    print("coin  ->", OUT_COIN, os.path.getsize(OUT_COIN), "bytes", small.size)


def make_fingerprint() -> None:
    # Drawn on a 512 canvas and shown at ~28 CSS px, so keep the ridges few and
    # well separated: 4 ridges with ~13px gaps at 128px read as a fingerprint.
    S = 512  # supersampled canvas, downsampled to 128
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    gold = (245, 216, 125, 255)
    gold_soft = (245, 216, 125, 190)
    w = 20  # stroke width at S scale (5px at 128)

    cx, cy = S // 2, int(S * 0.56)
    radii = [184, 136, 88, 40]  # 46 / 34 / 22 / 10 px at 128
    for i, r in enumerate(radii):
        start = 150 + i * 12
        end = 390 - i * 12
        box = [cx - r, cy - r, cx + r, cy + r]
        d.arc(box, start=start, end=end, fill=gold, width=w)
    # ridge tails running down both sides of the print
    for sx in (-1, 1):
        for k in range(2):
            r = radii[k]
            x = cx + sx * int(r * 0.86)
            y0 = cy + 10 + k * 8
            y1 = y0 + 60 - k * 12
            d.line([(x, y0), (x, y1)], fill=gold_soft, width=w - 4)

    out = img.resize((128, 128), Image.LANCZOS)
    os.makedirs(os.path.dirname(OUT_FP), exist_ok=True)
    out.save(OUT_FP, "PNG", optimize=True)
    print("fp    ->", OUT_FP, os.path.getsize(OUT_FP), "bytes", out.size)


if __name__ == "__main__":
    make_coin()
    make_fingerprint()
