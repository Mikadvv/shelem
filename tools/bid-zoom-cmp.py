import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
REF = r"D:\shelem\docs\screens\reference\03-auction-150.png"
im = Image.open(SHOT).convert("RGB")
ref = Image.open(REF).convert("RGB")

SX, SY, SW, SH = 14.55, 308.94, 400.92, 314.13     # sheet rect, CSS px
K = 2.0
# design -> device px
mx = lambda x: (SX + (x - 37) / 1007 * SW) * K
my = lambda y: (SY + (y - 812) / 789 * SH) * K

def strip(name, x0, y0, x1, y1, Z=3):
    a = ref.crop((x0, y0, x1, y1))
    b = im.crop((int(round(mx(x0))), int(round(my(y0))), int(round(mx(x1))), int(round(my(y1)))))
    b = b.resize(a.size, Image.LANCZOS)
    W, H = a.width * Z, a.height * Z
    a = a.resize((W, H), Image.NEAREST)
    b = b.resize((W, H), Image.NEAREST)
    out = Image.new("RGB", (W, H * 2 + 8), (255, 0, 255))
    out.paste(a, (0, 0))
    out.paste(b, (0, H + 8))
    out.save(r"D:\shelem\.psd-new\zoom-%s.png" % name)
    print("zoom-%s.png %s   ref rect %s  app device rect (%d,%d)-(%d,%d)" % (
        name, out.size, (x0, y0, x1, y1), mx(x0), my(y0), mx(x1), my(y1)))

strip("row", 95, 1140, 745, 1345, 2)      # quick lens, minus, cartouche, plus, shlem
strip("line", 340, 1060, 745, 1120, 3)    # the grey line
strip("pills", 80, 1395, 1005, 1555, 1)   # both pills
strip("head", 37, 812, 1043, 995, 1)      # head band + paragraph
