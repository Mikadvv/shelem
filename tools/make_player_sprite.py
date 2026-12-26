"""Build the Joker-Jump player sprite: Tjoker coin wearing a golden crown.

Sources (owner art, not in the repo):
  * D:\\shelem\\Tjoker assets\\Tjoker in game coin.png  -> coin body
  * D:\\shelem\\Tjoker assets\\آیکون اصلی.jpeg            -> crown (crop + mask)

Output: public/assets/brand/tjoker-player.png (128x128, transparent)
Run:    python tools/make_player_sprite.py
"""
from __future__ import annotations

import os

from PIL import Image, ImageFilter

SRC = r"D:\shelem\Tjoker assets"
COIN_SRC = os.path.join(SRC, "Tjoker in game coin.png")
MAIN_SRC = os.path.join(SRC, "آیکون اصلی.jpeg")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "brand", "tjoker-player.png")

# crown rectangle inside the 1024x1024 main icon
CROWN_BOX = (370, 185, 680, 425)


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
            # joker hat at the lower-right of the crop
            hat = x > 278 and y > 130
            # Tjoker coin peeking in at the bottom-centre of the crop
            coin = y > 222 and abs(x - 165) < 100
            if teal or card or hat or coin:
                px[x, y] = (r, g, b, 0)
    # soften the cut edge a little so the crown blends on the felt
    a = im.getchannel("A").filter(ImageFilter.GaussianBlur(0.7))
    im.putalpha(a)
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
    S = 128
    coin = coin_layer(100)
    crown = crown_layer()
    cw = 72
    ch = max(1, round(crown.height * cw / crown.width))
    crown = crown.resize((cw, ch), Image.LANCZOS)

    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    coin_y = S - coin.height  # 28
    canvas.alpha_composite(coin, ((S - coin.width) // 2, coin_y))
    crown_y = max(0, coin_y - ch + 16)  # crown base sits on the coin's top rim
    canvas.alpha_composite(crown, ((S - cw) // 2, crown_y))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    canvas.save(OUT, "PNG", optimize=True)
    print("player ->", OUT, os.path.getsize(OUT), "bytes", canvas.size, "crown", (cw, ch), "crown_y", crown_y)


if __name__ == "__main__":
    build()
