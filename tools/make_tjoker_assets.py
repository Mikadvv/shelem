"""Build the Tjoker brand assets from the owner's source art.

Sources (not in the repo):
    D:\\shelem\\Tjoker assets\\TJOKER official coin.png   (1024x1024, RGBA)
    D:\\shelem\\Tjoker assets\\Tjoker in game coin.png    (1024x1024, RGBA)
    D:\\shelem\\Tjoker assets\\Tjoker Persian Banner.png  (1152x864, RGBA)
    D:\\shelem\\Tjoker assets\\Tjoker English Banner.png
    D:\\shelem\\Tjoker assets\\Tjoker Arabic Banner.png

Outputs:
  - public/assets/brand/tjoker-coin.png / -128            (official coin)
  - public/assets/brand/tjoker-ingame-coin.png / -64      (in-game coin)
  - public/assets/ui-g/g-logo.png (+ -en, -ar)            (login gate logo lockup)
  - the teal "currency" plates that had a baked Tether disc -> the Tjoker coin disc
  - public/icons/*  + public/favicon.ico + public/apple-touch-icon.png (app icon)
"""
import os
import sys

from PIL import Image, ImageChops, ImageDraw

SRC = r"D:\shelem\Tjoker assets"
ROOT = r"D:\shelem-live\public"
ASSETS = os.path.join(ROOT, "assets")

OFFICIAL = os.path.join(SRC, "TJOKER official coin.png")
INGAME = os.path.join(SRC, "Tjoker in game coin.png")
BANNERS = {
    "": os.path.join(SRC, "Tjoker Persian Banner.png"),
    "-en": os.path.join(SRC, "Tjoker English Banner.png"),
    "-ar": os.path.join(SRC, "Tjoker Arabic Banner.png"),
}

# (asset path, disc centre, disc radius, coin)  -- measured on the baked plates
PLATES = [
    ("ui-h/h-bar-teth.png", (25.5, 25.5), 24.0, "ingame"),
    ("ui-s/s-bar-teth.png", (25.0, 25.0), 24.0, "ingame"),
    ("ui-p/pf-bar-usdt.png", (39.0, 40.0), 37.5, "official"),
    ("ui-miz/mz-chip-teal.png", (131.5, 20.0), 19.8, "ingame"),
    ("ui-s/s-chip-teal.png", (201.5, 20.5), 19.8, "ingame"),
    ("ui-t/t-tether-disc.png", (27.0, 27.0), 26.8, "ingame"),
    ("ui-t/t-chip-usd.png", (145.0, 50.0), 21.6, "ingame"),
]

ICON_SIZES = [1024, 512, 256, 192, 180, 152, 120, 96, 72, 64, 48, 32, 16]


def load_coin(path: str, size: int) -> Image.Image:
    """Crop a coin to its alpha bbox, centre it in a square, resize, apply a circle mask."""
    im = Image.open(path).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    bbox = a.getbbox()
    if bbox:
        im = im.crop(bbox)
    side = max(im.width, im.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    sq = sq.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    sq.putalpha(ImageChops.multiply(sq.getchannel("A"), mask))
    return sq


def save_png(im: Image.Image, path: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True)
    print(f"  {os.path.relpath(path, ROOT).replace(os.sep, '/')}: {os.path.getsize(path) / 1024:.1f} KB")


def build_coins() -> None:
    print("coins")
    brand = os.path.join(ASSETS, "brand")
    save_png(load_coin(OFFICIAL, 512), os.path.join(brand, "tjoker-coin.png"))
    save_png(load_coin(OFFICIAL, 128), os.path.join(brand, "tjoker-coin-128.png"))
    save_png(load_coin(INGAME, 256), os.path.join(brand, "tjoker-ingame-coin.png"))
    save_png(load_coin(INGAME, 64), os.path.join(brand, "tjoker-ingame-coin-64.png"))


def build_logos() -> None:
    print("login logo lockups")
    for suffix, path in BANNERS.items():
        im = Image.open(path).convert("RGBA")
        bbox = im.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
        im.thumbnail((800, 600), Image.LANCZOS)
        out = os.path.join(ASSETS, "ui-g", "g-logo%s.png" % suffix)
        save_png(im, out)


def build_plates() -> None:
    print("currency plates")
    for rel, (cx, cy), r, which in PLATES:
        path = os.path.join(ASSETS, rel)
        base = Image.open(path).convert("RGBA")
        coin = load_coin(OFFICIAL if which == "official" else INGAME, int(round(r * 2)))
        base.alpha_composite(coin, (int(round(cx - r)), int(round(cy - r))))
        save_png(base, path)


def build_icons() -> None:
    print("app icons")
    icons = os.path.join(ROOT, "icons")
    os.makedirs(icons, exist_ok=True)
    for size in ICON_SIZES:
        out = os.path.join(icons, "tjoker-%d.png" % size)
        save_png(load_coin(OFFICIAL, size), out)
    # maskable: coin on the brand emerald, 12% padding inside the safe zone
    size = 512
    pad = int(size * 0.12)
    bg = Image.new("RGBA", (size, size), (5, 28, 23, 255))
    coin = load_coin(OFFICIAL, size - pad * 2)
    bg.alpha_composite(coin, (pad, pad))
    save_png(bg, os.path.join(icons, "tjoker-maskable-512.png"))
    # root-level apple touch icon + favicon.ico
    save_png(load_coin(OFFICIAL, 180), os.path.join(ROOT, "apple-touch-icon.png"))
    ico_src = load_coin(OFFICIAL, 64)
    ico_src.save(
        os.path.join(ROOT, "favicon.ico"),
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(f"  favicon.ico: {os.path.getsize(os.path.join(ROOT, 'favicon.ico')) / 1024:.1f} KB")


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which in ("all", "coins"):
        build_coins()
    if which in ("all", "logos"):
        build_logos()
    if which in ("all", "plates"):
        build_plates()
    if which in ("all", "icons"):
        build_icons()
