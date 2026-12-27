"""Cut the owner's ready-made lobby plates into the app assets.

Source (not in the repo, `D:\\shelem\\Tjoker assets`):

  * بنر آماده اگه لازم بشه.png  (864x1152, transparent background)
        row 1      full-width orange "resume game" plate -> ui-h/h-plate-resume
        row 2 left mini-game card (crowned Tjoker)        -> ui-h/h-card-mini
        row 2 right free-practice card (cards + cap)      -> ui-h/h-card-practice
        row 3 left lucky-wheel card                       -> ui-h/h-card-wheel
        row 3 right daily-reward card (gift box)          -> ui-h/h-card-daily

  The matching icon-only sheet `آیکون های روی بنر ها.png` is kept as a master
  for later use (the ready plates already have the icons baked in on the left,
  leaving the right side clear for the live i18n captions).

Outputs are NEW WebP names on purpose: the asset cache is keyed by URL and
served immutable for a year, so new artwork must get a new file name and be
listed in asset-manifest.json (tools/update-asset-manifest.mjs).

Run:  python tools/make_lobby_cards_assets.py
"""
from __future__ import annotations

import os

import numpy as np
from PIL import Image

SRC_DIR = r"D:\shelem\Tjoker assets"
SHEET = os.path.join(SRC_DIR, "بنر آماده اگه لازم بشه.png")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI_H = os.path.join(ROOT, "public", "assets", "ui-h")

# name -> (output file stem, webp width)
SPECS = {
    "resume": ("h-plate-resume", 900),
    "mini": ("h-card-mini", 420),
    "practice": ("h-card-practice", 420),
    "wheel": ("h-card-wheel", 420),
    "daily": ("h-card-daily", 420),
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


def bands(mask: np.ndarray, axis: int, gap: int, min_size: int) -> list[tuple[int, int]]:
    """Split a 1-D "is there art here" signal into runs separated by `gap`."""
    hits = np.where(mask)[0]
    out: list[tuple[int, int]] = []
    if hits.size == 0:
        return out
    start = prev = int(hits[0])
    for h in hits[1:]:
        h = int(h)
        if h > prev + gap:
            if prev - start + 1 >= min_size:
                out.append((start, prev + 1))
            start = h
        prev = h
    if prev - start + 1 >= min_size:
        out.append((start, prev + 1))
    return out


def split_sheet(path: str) -> dict[str, Image.Image]:
    sheet = Image.open(path).convert("RGBA")
    alpha = np.asarray(sheet.getchannel("A")) > 24
    row_bands = bands(alpha.any(axis=1), 1, gap=8, min_size=40)
    if len(row_bands) != 3:
        raise SystemExit(f"expected 3 row bands in the sheet, found {len(row_bands)}: {row_bands}")
    names = [["resume"], ["mini", "practice"], ["wheel", "daily"]]
    out: dict[str, Image.Image] = {}
    for (y0, y1), row_names in zip(row_bands, names):
        cols = bands(alpha[y0:y1].any(axis=0), 0, gap=8, min_size=40)
        if len(cols) != len(row_names):
            raise SystemExit(f"row {y0}-{y1}: expected {len(row_names)} plates, found {len(cols)}: {cols}")
        for (x0, x1), name in zip(cols, row_names):
            out[name] = trim(sheet.crop((x0, y0, x1, y1)))
    return out


def build() -> None:
    plates = split_sheet(SHEET)
    for name, (stem, web_w) in SPECS.items():
        art = plates[name]
        print(f"{name}: master {art.width}x{art.height} (aspect {art.width / art.height:.3f})")
        web_im = resize(art, web_w)
        web_path = os.path.join(UI_H, stem + ".webp")
        web_im.save(web_path, "WEBP", quality=90, method=6, alpha_quality=100)
        print(f"  {stem}.webp  {web_im.width}x{web_im.height}  {kb(web_path)}")


if __name__ == "__main__":
    build()
