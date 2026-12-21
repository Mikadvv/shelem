"""Stitch the two window-tall captures of the taller profile screen.

    python tools/pf-stitch.py top.png bottom.png shift win out.png
    (bottom.png was shot with #home shifted up by `shift` px; `win` is the painted
    window height -- the element screenshots are black below the fold)

The top capture holds the app's y 0..win-1 and the shifted one y shift..shift+win-1.
"""
import sys
from PIL import Image

top, bot, shift, win, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
a = Image.open(top).convert("RGB")
b = Image.open(bot).convert("RGB")
W = a.width
canvas = Image.new("RGB", (W, shift + win), (12, 20, 24))
canvas.paste(a.crop((0, 0, W, min(shift, a.height))), (0, 0))
# The shifted capture paints the window slice at the element-relative offset, i.e. its
# rows shift..shift+win hold the app's y shift..shift+win and everything above is black.
canvas.paste(b.crop((0, shift, W, min(shift + win, b.height))), (0, shift))
canvas.save(out)
print(out, canvas.size, "from", a.size, b.size, "shift", shift, "win", win)
