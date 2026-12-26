"""Build the Joker-Jump player sprite: Tjoker coin wearing a golden crown.

Sources (owner art, not in the repo):
  * D:\\shelem\\Tjoker assets\\Tjoker in game coin.png  -> coin body
  * D:\\shelem\\Tjoker assets\\آیکون اصلی.jpeg            -> crown (crop + mask)

Layout (128 x S_H sprite, transparent):
  * coin  = 100 px circle anchored to the bottom edge (so its bottom sits on the
            track ground when the sprite is displayed 44 px wide)
  * crown = 72 px wide, raised until its two lower corners are TANGENT to the
            coin's top rim (it rests on the coin instead of covering it)

Output: public/assets/brand/tjoker-player.png (128x141, transparent)
Run:    python tools/make_player_sprite.py
"""
from __future__ import annotations

import math
import os
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

SRC = r"D:\shelem\Tjoker assets"
COIN_SRC = os.path.join(SRC, "Tjoker in game coin.png")
MAIN_SRC = os.path.join(SRC, "آیکون اصلی.jpeg")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "brand", "tjoker-player.png")

# crown rectangle inside the 1024x1024 main icon
CROWN_BOX = (370, 185, 680, 425)

SPRITE_W = 128
COIN_SIZE = 100
CROWN_W = 72
TOP_MARGIN = 4


def _drop_small_components(alpha: np.ndarray, min_area: int) -> np.ndarray:
    """Return a keep-mask: connected alpha blobs with at least `min_area` px."""
    mask = alpha > 16
    h, w = mask.shape
    seen = np.zeros_like(mask)
    keep = np.zeros_like(mask)
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            q = deque([(y, x)])
            seen[y, x] = True
            blob = []
            while q:
                cy, cx = q.popleft()
                blob.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            q.append((ny, nx))
            if len(blob) >= min_area:
                for cy, cx in blob:
                    keep[cy, cx] = True
    return keep


def crown_layer() -> Image.Image:
    im = Image.open(MAIN_SRC).convert("RGBA").crop(CROWN_BOX)
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            teal = (g > r + 10 and b > r - 5) or (r < 45 and g < 95 and b < 95)
            # white playing card at the lower-left of the crop
            card = x < 52 and y > 128 and min(r, g, b) > 150 and (r - b) < 70
            # thin white card edge line running down the lower-left corner
            # (grey/white pixels, unlike the saturated gold crown)
            card_edge = x < 90 and y > 120 and abs(r - g) < 26 and (r - b) < 62 and 55 < r < 205
            # joker hat at the lower-right of the crop
            hat = x > 278 and y > 130
            # Tjoker coin peeking in at the bottom-centre of the crop
            coin = (y > 222 and abs(x - 165) < 100) or (
                y > 206 and 100 < x < 190 and r > 220 and g > 200 and b > 80
            )
            # remaining card-line fragment below the crown band
            tail = y > 218 and x < 70
            if teal or card or card_edge or hat or coin or tail:
                px[x, y] = (r, g, b, 0)
    # soften the cut edge a little so the crown blends on the felt
    a = im.getchannel("A").filter(ImageFilter.GaussianBlur(0.7))
    arr = np.asarray(im).copy()
    arr[..., 3] = np.asarray(a)
    # drop stray specks (joker-hat crumbs on the right, card crumbs on the left)
    keep = _drop_small_components(arr[..., 3], 400)
    arr[~keep] = 0
    im = Image.fromarray(arr, "RGBA")
    bbox = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    return im.crop(bbox) if bbox else im


def coin_layer(size: int) -> Image.Image:
    im = Image.open(COIN_SRC).convert("RGBA")
    a = im.getchannel("A").point(lambda v: 255 if v > 8 else 0)
    bbox = a.getbbox()
    if bbox:
        im = im.crop(bbox)
    side = max(im.width, im.height)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    return sq.resize((size, size), Image.LANCZOS)


def build() -> None:
    crown = crown_layer()
    cw = CROWN_W
    ch = max(1, round(crown.height * cw / crown.width))
    crown = crown.resize((cw, ch), Image.LANCZOS)

    # lowest rows of the resized crown: how far from the centre do the lower
    # corners reach?  That half-width decides where the coin rim is tangent.
    ca = np.asarray(crown)[..., 3]
    bottom_half = 0.0
    for y in range(max(0, ch - 4), ch):
        xs = np.where(ca[y] > 40)[0]
        if len(xs):
            bottom_half = max(bottom_half, float(xs.max() - (cw - 1) / 2.0), float((cw - 1) / 2.0 - xs.min()))

    r = COIN_SIZE / 2.0
    half = min(bottom_half, r - 0.5)
    tangent_depth = r - math.sqrt(r * r - half * half)  # how far below the coin top the rim is at +-half
    spr_h = math.ceil(COIN_SIZE + TOP_MARGIN + ch - tangent_depth)
    coin = coin_layer(COIN_SIZE)

    canvas = Image.new("RGBA", (SPRITE_W, spr_h), (0, 0, 0, 0))
    coin_x = (SPRITE_W - COIN_SIZE) // 2
    coin_y = spr_h - COIN_SIZE
    canvas.alpha_composite(coin, (coin_x, coin_y))
    crown_x = (SPRITE_W - cw) // 2
    crown_y = round(coin_y + tangent_depth - ch)
    assert crown_y >= 0, f"crown clipped: crown_y={crown_y}"
    canvas.alpha_composite(crown, (crown_x, crown_y))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    canvas.save(OUT, "PNG", optimize=True)
    print(
        "player ->", OUT, os.path.getsize(OUT), "bytes", canvas.size,
        "crown", (cw, ch), "crown_y", crown_y, "coin_y", coin_y,
        "bottom_half", round(bottom_half, 1), "tangent_depth", round(tangent_depth, 1),
    )


if __name__ == "__main__":
    build()
