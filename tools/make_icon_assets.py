"""Build the Tjoker app/PWA icons and the loading-screen emblem from the
owner's latest artwork (not in the repo):

    D:\\shelem\\Tjoker assets\\آیکون اصلی.jpeg   (1024x1024, RGB)  -> app / PWA / favicon icon
    D:\\shelem\\Tjoker assets\\آیکون گرد.png      (1024x1024, RGBA) -> loading-screen emblem
    D:\\shelem\\Tjoker assets\\آیکون مربعی.png    (1024x1024, RGBA) -> spare square brand mark

Outputs:
  * public/icons/tjoker-<size>.png (16..1024) + tjoker-maskable-512.png
  * public/favicon.ico + public/apple-touch-icon.png
  * public/assets/brand/tjoker-round.png  (256, transparent outside the coin)
  * public/assets/brand/tjoker-square.png (256, transparent outside the plaque)

Run:  python tools/make_icon_assets.py
"""
from __future__ import annotations

import os
from PIL import Image, ImageFilter

SRC = r"D:\shelem\Tjoker assets"
MAIN = os.path.join(SRC, "آیکون اصلی.jpeg")
ROUND = os.path.join(SRC, "آیکون گرد.png")
SQUARE = os.path.join(SRC, "آیکون مربعی.png")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
ICONS = os.path.join(PUBLIC, "icons")
BRAND = os.path.join(PUBLIC, "assets", "brand")

ICON_SIZES = [1024, 512, 256, 192, 180, 152, 120, 96, 72, 64, 48, 32, 16]
# dark teal backdrop of the main icon (sampled from its corners/edges)
BG = (8, 39, 38, 255)


def _kb(path: str) -> str:
    return f"{os.path.getsize(path) / 1024:.1f} KB"


def save_png(im: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "PNG", optimize=True)
    print(f"  {os.path.relpath(path, PUBLIC).replace(os.sep, '/')}: {_kb(path)}")


def load_square_rgb(path: str, size: int) -> Image.Image:
    """Open a full-bleed square source and resize it to `size` (opaque)."""
    im = Image.open(path).convert("RGB")
    side = min(im.width, im.height)
    if im.width != im.height:
        left = (im.width - side) // 2
        top = (im.height - side) // 2
        im = im.crop((left, top, left + side, top + side))
    return im.resize((size, size), Image.LANCZOS)


def load_transparent_mark(path: str, size: int) -> Image.Image:
    """Crop a transparent mark to its alpha bbox, centre it in a square, resize."""
    im = Image.open(path).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    bbox = a.getbbox()
    if bbox:
        im = im.crop(bbox)
    side = max(im.width, im.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    return sq.resize((size, size), Image.LANCZOS)


def build_icons() -> None:
    print("app icons <- آیکون اصلی.jpeg")
    os.makedirs(ICONS, exist_ok=True)
    for size in ICON_SIZES:
        save_png(load_square_rgb(MAIN, size), os.path.join(ICONS, f"tjoker-{size}.png"))
    # maskable: same art inset on its own backdrop colour so launcher masks never clip it
    size = 512
    inset = int(size * 0.07)
    canvas = Image.new("RGBA", (size, size), BG)
    art = load_square_rgb(MAIN, size - inset * 2).convert("RGBA")
    canvas.alpha_composite(art, (inset, inset))
    save_png(canvas, os.path.join(ICONS, "tjoker-maskable-512.png"))
    # root-level apple touch icon + favicon.ico
    save_png(load_square_rgb(MAIN, 180), os.path.join(PUBLIC, "apple-touch-icon.png"))
    ico = load_square_rgb(MAIN, 48)
    ico.save(
        os.path.join(PUBLIC, "favicon.ico"),
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(f"  favicon.ico: {_kb(os.path.join(PUBLIC, 'favicon.ico'))}")


def _erode_alpha(im: Image.Image, px: int = 1) -> Image.Image:
    """Shrink the alpha edge so a white matte fringe from the source is removed."""
    a = im.getchannel("A").filter(ImageFilter.MinFilter(px * 2 + 1))
    out = im.copy()
    out.putalpha(a)
    return out


def build_brand_marks() -> None:
    print("brand marks")
    save_png(load_transparent_mark(ROUND, 256), os.path.join(BRAND, "tjoker-round.png"))
    # the square source sits on white: erode the edge to drop the white fringe
    square = _erode_alpha(load_transparent_mark(SQUARE, 256), 1)
    save_png(square, os.path.join(BRAND, "tjoker-square.png"))


if __name__ == "__main__":
    build_icons()
    build_brand_marks()
