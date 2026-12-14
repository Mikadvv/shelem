# -*- coding: utf-8 -*-
"""Measure the baked-in dynamic/decoration bits: green LIVE badge, navy LIVE pill,
the small capsule star.  Also dump a 3x zoom of each whole canvas."""
import numpy as np
from PIL import Image, ImageDraw

SRC = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f\\frame.png"
im = Image.open(SRC).convert("RGBA")
A = np.asarray(im).astype(np.float32)
al = A[..., 3]
R, G, B = A[..., 0], A[..., 1], A[..., 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B

# canvas geometry from the ring: gold ring (275,569,673,967), silver (832,570,1230,967)
CANV = {"gold": (267, 521, 682, 992), "silver": (824, 522, 1239, 993)}
WIN = {"gold": (299, 593, 649, 943), "silver": (856, 594, 1206, 943)}

green = (al > 10) & (G - R > 22) & (G - B > 22) & (G > 80)
for name, (cx0, cy0, cx1, cy1) in CANV.items():
    sub = np.zeros_like(green)
    sub[cy0:cy1, cx0:cx1] = True
    m = green & sub
    ys, xs = np.nonzero(m)
    print("%-6s green box=(%d,%d,%d,%d) n=%d   canvas-rel=(%d,%d,%d,%d)" %
          (name, xs.min(), ys.min(), xs.max(), ys.max(), int(m.sum()),
           xs.min() - cx0, ys.min() - cy0, xs.max() - cx0, ys.max() - cy0))
    # the strong core, where green is saturated (the pill itself, not the glow)
    core = m & (G - R > 60) & (G > 120)
    ys2, xs2 = np.nonzero(core)
    if xs2.size:
        print("       core  box=(%d,%d,%d,%d)  canvas-rel=(%d,%d,%d,%d)" %
              (xs2.min(), ys2.min(), xs2.max(), ys2.max(),
               xs2.min() - cx0, ys2.min() - cy0, xs2.max() - cx0, ys2.max() - cy0))

# navy pill + star, measured inside the window
for name, (wx0, wy0, wx1, wy1) in WIN.items():
    w = A[wy0:wy1, wx0:wx1]
    a = w[..., 3] > 10
    rr, gg, bb = w[..., 0], w[..., 1], w[..., 2]
    lw = 0.299 * rr + 0.587 * gg + 0.114 * bb
    navy = a & (bb - rr > 12) & (lw < 130)
    ys, xs = np.nonzero(navy)
    print("%-6s navy ink in window: %d px  box=(%d,%d,%d,%d)" %
          (name, int(navy.sum()), xs.min() + wx0, ys.min() + wy0, xs.max() + wx0, ys.max() + wy0))
    # row profile of the top half of the window (where the navy pill lives)
    for yy in range(0, 120, 6):
        row = np.nonzero(navy[yy])[0]
        if row.size > 3:
            print("        y=%4d  x %4d..%4d  n=%d" % (yy + wy0, row.min() + wx0, row.max() + wx0, row.size))
    star = a & (rr > 170) & (gg > 115) & (gg < 210) & (bb < 130) & (rr - bb > 60)
    # the star sits on the name capsule, bottom band of the window
    band = np.zeros_like(star); band[300:, :] = True
    st = star & band
    ys, xs = np.nonzero(st)
    print("%-6s capsule-star ink %d px box=(%d,%d,%d,%d)  canvas-rel=(%d,%d,%d,%d)" %
          (name, int(st.sum()), xs.min() + wx0, ys.min() + wy0, xs.max() + wx0, ys.max() + wy0,
           xs.min() + wx0 - CANV[name][0], ys.min() + wy0 - CANV[name][1],
           xs.max() + wx0 - CANV[name][0], ys.max() + wy0 - CANV[name][1]))

tiles = []
for name, (x0, y0, x1, y1) in CANV.items():
    c = im.crop((x0, y0, x1, y1))
    bg = Image.new("RGB", c.size, (255, 0, 255))
    bg.paste(c, (0, 0), c)
    tiles.append((name, bg.resize((c.width * 3, c.height * 3), Image.NEAREST)))
W = max(t[1].width for t in tiles) + 8
H = sum(t[1].height for t in tiles) + 16 * len(tiles)
sheet = Image.new("RGB", (W, H), (255, 255, 255))
d = ImageDraw.Draw(sheet)
y = 0
for k, t in tiles:
    d.text((4, y + 2), k, fill=(0, 0, 0))
    sheet.paste(t, (0, y + 14))
    y += t.height + 16
sheet.save("D:\\shelem\\.psd-new\\sf-canvas-zoom.png")
print("->", sheet.size)
