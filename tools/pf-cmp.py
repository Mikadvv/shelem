"""Stitch the two frozen shots of the profile screen into one 460-wide picture of it,
then lay it beside the owner's mock, half by half.

    python tools/pf-cmp.py

Shot A is the screen from its head with the scroller at row 0.  Shot B is the same
window with the whole screen pushed SHIFT px up and the scroller at its foot, because
the viewport is only 633 tall and the screen is 985:

    content row c  ->  A row 68 + c
    content row c  ->  B row 68 + c - SHIFT - scrollTop   (scrollTop = 143 here)
"""
import numpy as np
from PIL import Image

D = r"D:\shelem\.psd-new"
W = 460
H = 985
HEAD = 68          # the header band, outside the scroller
SHIFT = 300        # shot B's own offset
SCROLL = 143       # shot B's scrollTop
OFF = SHIFT + SCROLL - HEAD           # 375: B's row that carries content row 0

A_ROW0 = HEAD                          # A's row that carries content row 0


def main():
    a = Image.open(D + r"\_a0.png").convert("RGB")
    b = Image.open(D + r"\_a1.png").convert("RGB")
    print("A", a.size, "B", b.size, "shifted by", OFF)

    # the two shots must agree where they overlap: content c is A row 68+c and B row c-OFF
    c0, c1 = 375, 630
    la = np.asarray(a.crop((0, A_ROW0 + c0, W, A_ROW0 + c1)), np.int16)
    lb = np.asarray(b.crop((0, c0 - OFF, W, c1 - OFF)), np.int16)
    print("overlap mean abs diff", float(np.abs(la - lb).mean()))

    out = Image.new("RGB", (W, H))
    out.paste(a.crop((0, 0, W, 630)), (0, 0))
    out.paste(b.crop((0, 630 - OFF, W, (630 - OFF) + (H - 630))), (0, 630))
    out.save(D + r"\mine-full.png", quality=94)
    print("wrote mine-full.png", out.size)

    mock = Image.open(D + r"\mock-profile.jpg").convert("RGB")
    mw, _mh = mock.size
    for i, (y0, y1) in enumerate([(0, 520), (500, H)]):
        band = out.crop((0, y0, W, y1))
        mb = mock.crop((0, y0, mw, y1))
        canvas = Image.new("RGB", (mw + W + 8, max(band.height, mb.height)), (28, 28, 28))
        canvas.paste(mb, (0, 0))
        canvas.paste(band, (mw + 8, 0))
        name = f"cmp-{'top' if i == 0 else 'bot'}.png"
        canvas.save(D + "\\" + name, quality=93)
        print(name, canvas.size, "(left: the mock, right: the screen)")


main()
