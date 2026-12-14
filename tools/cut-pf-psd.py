# -*- coding: utf-8 -*-
"""Cut the profile screen's own pieces out of the owner's PSD, alpha-clean.

    python tools/cut-pf-psd.py [--preview]

«استایل جدید/پروفایل.psd» ships this screen's parts *open* -- one layer per piece,
each on its own transparent ground.  This writes them straight into the screen's kit
(`web/assets/ui-p/`) with the layer's own alpha, so nothing carries a plate behind it:

  2  L26  the top card's frame: gold rail, leaf corners, the «Shelem Live» tab
  3  L27  the wide cards' frame: gold rail outside, emerald rail inside, gem side rails
  4  L28  the ready-made card: teal body, gold hairline, filigree corner and a centred
          flourish at its head -- the frame every other section wears
  1  L25  the same frame, small: the box inside the game card and the history's rows
  12 L17  green button (gift)      13 L16  gold pill button
  19 L10  wide green button (swap) 20 L9  wide gold button (coins)   21 L8 copy
  22 L7   coin bar                 23 L6  USDT bar
  14..18 L15..L11  the five medals: trophy, diamond, shield, joker, handshake
  24 L5 crown   25 L4 back chevron   26 L3 verified seal   27 L2 gear

Every one of them is the sheet's own layer, cut with its own alpha.  An earlier pass
also *built* a corner frame from L24's filigree curl; the owner's answer was that the
ready frame layers were already there, which is what L28 and L25 are.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-p"

# out name            layer index   (tight-cropped to the layer's own alpha)
CUTS = [
    ("pf-f-hero.png", 2),
    ("pf-f-wide.png", 3),
    ("pf-f-card.png", 4),
    ("pf-f-box.png", 1),
    ("pf-btn-green.png", 12),
    ("pf-btn-gold.png", 13),
    ("pf-btn-wide-green.png", 19),
    ("pf-btn-wide-gold.png", 20),
    ("pf-btn-copy.png", 21),
    ("pf-bar-coin.png", 22),
    ("pf-bar-usdt.png", 23),
    ("pf-medal-1.png", 14),
    ("pf-medal-2.png", 15),
    ("pf-medal-3.png", 16),
    ("pf-medal-4.png", 17),
    ("pf-medal-5.png", 18),
    ("pf-crown.png", 24),
    ("pf-back.png", 25),
    ("pf-check.png", 26),
    ("pf-gear.png", 27),
]

GOLD_HI = (250, 230, 178)
GOLD_MID = (206, 164, 92)
GOLD_LO = (128, 88, 34)
SL = 64          # the plain frame's corner block, in its own px (9-slice slice)
PW, PH = 480, 240

# L26's own interior: the teal the owner laid inside the top card's frame
BODY_RGB = (20, 43, 52)
BODY_A = 0.45
BODY = {"pf-f-hero.png", "pf-f-wide.png"}


def fill_interior(im, rgb, alpha):
    """The two frames are *open*: their interior is empty.  A card frame on this
    screen also carries the card's body, so the hole is flooded with the same
    translucent teal the PSD itself lays inside L26 -- the frames then all read as
    one family, and the screen needs no plate behind them."""
    a = np.array(im, np.uint8)
    al = a[..., 3]
    mask = Image.fromarray(((al <= 6) * 255).astype(np.uint8), "L")
    ImageDraw.floodfill(mask, (0, 0), 128, thresh=0)
    interior = np.array(mask) == 255
    for n, v in enumerate(rgb):
        a[..., n][interior] = v
    a[..., 3][interior] = round(alpha * 255)
    return Image.fromarray(a, "RGBA")


def layer_rgba(psd_layers, i):
    a = np.array(psd_layers[i].numpy(), np.float32)
    if a.max() > 2:
        a /= 255.0
    return a


def tight(a, floor=0.02):
    """The layer's own box: alpha above 2% is the art, below it is the faint halo a
    Photoshop shadow leaves behind -- keeping that would pad every piece with empty
    margin and shrink the glyph inside the box the screen lays it on."""
    al = a[..., 3]
    ys, xs = np.where(al > floor)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def clean(a, floor=0.004):
    """A cut piece never carries colour under a transparent pixel -- the pixels the
    layer does not draw at all are zeroed in every channel, so nothing can fringe a
    white or grey plate when the browser resamples the piece onto a dark screen."""
    a = a.copy()
    low = a[..., 3] < floor
    a[..., 3][low] = 0.0
    a[..., :3][low] = 0.0
    return np.clip(a, 0, 1)


def save(a, name, body=False):
    a = clean(a)
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGBA")
    if body:
        im = fill_interior(im, BODY_RGB, BODY_A)
        a = np.array(im, np.float32) / 255.0
    im.save(os.path.join(OUT, name), optimize=True)
    al = a[..., 3]
    white = (al > 0.5) & (a[..., :3].min(axis=2) > 0.92)
    clear = (al <= 0.004)
    bad = 100.0 * white.sum() / max(1, al.size)
    print("  %-22s %4dx%-4d clear %4.0f%%  opaque-white %4.2f%%  %s"
          % (name, im.width, im.height, 100 * clear.mean(), bad,
             "OK" if bad < 3 else "!! white"))
    return im


def corner_piece(psd_layers, i, box):
    a = layer_rgba(psd_layers, i)
    a = tight(a)
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGBA")
    return im.resize(box, Image.LANCZOS)


def build_plain(psd_layers, name, size, curl, inset, radius, rail):
    """The simple category frame: a thin gold double rail with L24's filigree curl
    inside each corner -- the mock's own small box, and nothing more elaborate.
    Two sizes are built: one for a wide card (the mock draws these near 3:1) and one
    for the four cells inside the game card, so the curl never comes out squashed."""
    w, h = size
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    mid_w, hi_w = int(round(rail[0])), int(round(rail[1]))
    d.rounded_rectangle([1.2, 1.2, w - 2.2, h - 2.2], radius=radius,
                        outline=GOLD_MID + (235,), width=mid_w)
    d.rounded_rectangle([1.2 + mid_w + 0.8, 1.2 + mid_w + 0.8, w - 2.2 - mid_w - 0.8,
                         h - 2.2 - mid_w - 0.8], radius=max(2, radius - mid_w - 1),
                        outline=GOLD_HI + (150,), width=hi_w)
    cw, ch = curl
    piece = corner_piece(psd_layers, 5, (cw, ch))
    # L24 is drawn as a top-left corner: it arms right and down from its own top-left
    spots = [
        (inset, inset, False, False),
        (w - inset - cw, inset, True, False),
        (inset, h - inset - ch, False, True),
        (w - inset - cw, h - inset - ch, True, True),
    ]
    for x, y, fx, fy in spots:
        c = piece.transpose(Image.FLIP_LEFT_RIGHT) if fx else piece
        c = c.transpose(Image.FLIP_TOP_BOTTOM) if fy else c
        img.alpha_composite(c, (int(x), int(y)))
    a = np.array(img, np.float32) / 255.0
    return save(a, name, body=True)


def main():
    psd = PSDImage.open(PSD)
    layers = list(psd)
    print("cutting %d pieces from %s" % (len(CUTS), os.path.basename(PSD)))
    for name, i in CUTS:
        a = tight(layer_rgba(layers, i))
        save(a, name, body=name in BODY)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    main()
