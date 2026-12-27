"""Rebuild the WEB (browser tab / PWA / apple-touch) icon set from the ROUND
Tjoker emblem master:

    D:\\shelem\\Tjoker assets\\آیکون گرد.png   (1024x1024, RGBA)

The square TJOKER plaque that used to back `tjoker-<size>.png` is kept on disk
for old manifests, but `index.html` and `manifest.webmanifest` now point at the
round set (`tjoker-round-*`), which also busts the 1-year immutable HTTP cache.

Outputs (all under public/):
  * icons/tjoker-round-<16..1024>.png      transparent outside the coin
  * icons/tjoker-round-maskable-512.png    coin at 78% on solid #03130f (safe zone)
  * icons/tjoker-round-touch-180.png       coin at 90% on solid #03130f (iOS)
  * apple-touch-icon.png                   same, 180, default iOS path
  * favicon.ico                            multi-size 16/32/48, round

Run:  python tools/make_web_icons_round.py
"""
from __future__ import annotations

import os
from PIL import Image, ImageFilter

SRC = r"D:\shelem\Tjoker assets\آیکون گرد.png"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
ICONS = os.path.join(PUBLIC, "icons")

ICON_SIZES = [1024, 512, 256, 192, 180, 152, 120, 96, 72, 64, 48, 32, 16]
# page background / manifest background_color
BG = (3, 19, 15, 255)
MASKABLE_SIZE = 512
MASKABLE_DIAMETER = 400  # <= 80% maskable safe zone
TOUCH_SIZE = 180
TOUCH_DIAMETER = 162


def _kb(path: str) -> str:
    return f"{os.path.getsize(path) / 1024:.1f} KB"


def save_png(im: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "PNG", optimize=True)
    print(f"  {os.path.relpath(path, PUBLIC).replace(os.sep, '/')}: {_kb(path)}")


def load_master() -> Image.Image:
    """Round emblem on a transparent square canvas, cropped to its alpha bbox
    and re-centred so every derivative is a full-bleed inscribed circle."""
    im = Image.open(SRC).convert("RGBA")
    alpha = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    bbox = alpha.getbbox()
    if bbox:
        im = im.crop(bbox)
    side = max(im.width, im.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.alpha_composite(im, ((side - im.width) // 2, (side - im.height) // 2))
    return sq


def resize_rgba(im: Image.Image, size: int) -> Image.Image:
    """Alpha-correct downsample (premultiplied) so the transparent corners never
    bleed a white/dark matte into the gold rim."""
    premul = im.convert("RGBa").resize((size, size), Image.LANCZOS)
    out = premul.convert("RGBA")
    if size <= 64:
        # small favicons: restore a little rim contrast after the heavy downsample
        rgb = out.convert("RGB").filter(ImageFilter.UnsharpMask(radius=1, percent=70, threshold=2))
        out = Image.merge("RGBA", (*rgb.split(), out.getchannel("A")))
    return out


def on_backdrop(art: Image.Image, canvas_size: int, diameter: int) -> Image.Image:
    canvas = Image.new("RGBA", (canvas_size, canvas_size), BG)
    inset = (canvas_size - diameter) // 2
    canvas.alpha_composite(resize_rgba(art, diameter), (inset, inset))
    return canvas


def build() -> None:
    master = load_master()
    print(f"master: {master.width}x{master.height} (cropped to alpha bbox)")

    print("transparent round icons")
    for size in ICON_SIZES:
        save_png(resize_rgba(master, size), os.path.join(ICONS, f"tjoker-round-{size}.png"))

    print("opaque icons")
    save_png(
        on_backdrop(master, MASKABLE_SIZE, MASKABLE_DIAMETER),
        os.path.join(ICONS, "tjoker-round-maskable-512.png"),
    )
    touch = on_backdrop(master, TOUCH_SIZE, TOUCH_DIAMETER)
    save_png(touch, os.path.join(ICONS, "tjoker-round-touch-180.png"))
    # default iOS path (no <link> needed)
    touch.convert("RGB").save(os.path.join(PUBLIC, "apple-touch-icon.png"), "PNG", optimize=True)
    print(f"  apple-touch-icon.png: {_kb(os.path.join(PUBLIC, 'apple-touch-icon.png'))}")

    ico = resize_rgba(master, 48)
    ico.save(
        os.path.join(PUBLIC, "favicon.ico"),
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(f"  favicon.ico: {_kb(os.path.join(PUBLIC, 'favicon.ico'))}")


if __name__ == "__main__":
    build()
