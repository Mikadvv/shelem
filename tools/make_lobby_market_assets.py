"""Cut the owner's two newest artwork sheets into the app assets.

Sources (not in the repo, `D:\\shelem\\Tjoker assets`):

  * آیکون برای بخش مارکت و لیبل های جدید مقدار سکه های طلایی و توکر.png
      1152x864 sheet with THREE sprites on transparent background:
        row 1  gold-coin balance bar   -> ui-h/h-bar-gold
        row 2  Tjoker balance bar      -> ui-h/h-bar-tjoker
        row 3  market tab icon         -> ui-h/h-nav-market
  * بنر اصلاح شده با سکه توکر برای صفحه لابی.png
      corrected lobby banner (Tjoker coin instead of the old Tether coin)
        -> ui-h/h-banner-lobby

Outputs:
  * new WebP files used by the RN web app (fresh file names on purpose: the
    asset cache is keyed by URL and served immutable for a year, so the only
    way to push the new art to clients is a new name, listed in
    asset-manifest.json)
  * the legacy ?view=web PNGs (same URLs as before) get the same artwork

Run:  python tools/make_lobby_market_assets.py
"""
from __future__ import annotations

import os

import numpy as np
from PIL import Image

SRC_DIR = r"D:\shelem\Tjoker assets"
SHEET = os.path.join(SRC_DIR, "آیکون برای بخش مارکت و لیبل های جدید مقدار سکه های طلایی و توکر.png")
BANNER = os.path.join(SRC_DIR, "بنر اصلاح شده با سکه توکر برای صفحه لابی.png")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI_H = os.path.join(ROOT, "public", "assets", "ui-h")

# webp body size (width in px) / legacy PNG width
SPECS = {
    # name: (web name, legacy png name, web width, png width)
    "bar-gold": ("h-bar-gold", "h-bar-coin", 640, 512),
    "bar-tjoker": ("h-bar-tjoker", "h-bar-teth", 640, 512),
    "nav-market": ("h-nav-market", "h-nav-2", 192, 160),
    # legacy banner PNG keeps its original 555px design width to stay light
    "banner": ("h-banner-lobby", "h-banner", 1024, 555),
}


def kb(path: str) -> str:
    return f"{os.path.getsize(path) / 1024:.1f} KB"


def trim(im: Image.Image, thr: int = 8) -> Image.Image:
    """Crop to the visible (alpha) bounding box."""
    alpha = np.asarray(im.getchannel("A"))
    ys, xs = np.where(alpha > thr)
    return im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def resize(im: Image.Image, width: int) -> Image.Image:
    """Alpha-correct (premultiplied) LANCZOS downscale."""
    height = max(1, round(im.height * width / im.width))
    return im.convert("RGBa").resize((width, height), Image.LANCZOS).convert("RGBA")


def split_sheet(path: str) -> dict[str, Image.Image]:
    """Split the sprite sheet into its row bands (separated by alpha gaps)."""
    sheet = Image.open(path).convert("RGBA")
    alpha = np.asarray(sheet.getchannel("A")) > 8
    rows = np.where(alpha.any(axis=1))[0]
    bands: list[tuple[int, int]] = []
    start = prev = int(rows[0])
    for r in rows[1:]:
        r = int(r)
        if r > prev + 4:
            bands.append((start, prev))
            start = r
        prev = r
    bands.append((start, prev))
    if len(bands) != 3:
        raise SystemExit(f"expected 3 sprites in the sheet, found {len(bands)}: {bands}")
    names = ["bar-gold", "bar-tjoker", "nav-market"]
    out: dict[str, Image.Image] = {}
    for (y0, y1), name in zip(bands, names):
        cols = np.where(alpha[y0 : y1 + 1].any(axis=0))[0]
        crop = sheet.crop((int(cols.min()), y0, int(cols.max()) + 1, y1 + 1))
        out[name] = trim(crop)
    return out


def build() -> None:
    sprites = split_sheet(SHEET)
    sprites["banner"] = trim(Image.open(BANNER).convert("RGBA"))

    for name, (web, png, web_w, png_w) in SPECS.items():
        art = sprites[name]
        print(f"{name}: master {art.width}x{art.height} (aspect {art.width / art.height:.3f})")

        web_im = resize(art, web_w)
        web_path = os.path.join(UI_H, web + ".webp")
        web_im.save(web_path, "WEBP", quality=90, method=6, alpha_quality=100)
        print(f"  {web}.webp  {web_im.width}x{web_im.height}  {kb(web_path)}")

        png_im = resize(art, png_w)
        png_path = os.path.join(UI_H, png + ".png")
        png_im.save(png_path, "PNG", optimize=True)
        print(f"  {png}.png   {png_im.width}x{png_im.height}  {kb(png_path)}")


if __name__ == "__main__":
    build()
