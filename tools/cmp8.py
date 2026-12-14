# -*- coding: utf-8 -*-
"""Side-by-side: sheet 8 (cover-fit to phone) | live lobby screenshot."""
import sys, io
from PIL import Image

SHEET = r'D:\shelem\استایل جدید\Gemini_Generated_Image (8).png'
LIVE = sys.argv[1] if len(sys.argv) > 1 else r'D:\shelem\docs\screens\lobby8-3.png'
OUT = sys.argv[2] if len(sys.argv) > 2 else r'D:\shelem\docs\screens\cmp-lobby8.png'
W, H = 430, 932


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im2 = im.resize((max(w, round(im.width * s)), max(h, round(im.height * s))), Image.LANCZOS)
    x = (im2.width - w) // 2
    y = (im2.height - h) // 2
    return im2.crop((x, y, x + w, y + h))


sheet = Image.open(SHEET).convert('RGB')
live = Image.open(LIVE).convert('RGB')
a = cover(sheet, W, H)
b = live.resize((W, H), Image.LANCZOS)
S = 2
out = Image.new('RGB', ((W * 2 + 8) * S, H * S), (16, 16, 16))
out.paste(a.resize((W * S, H * S), Image.LANCZOS), (0, 0))
out.paste(b.resize((W * S, H * S), Image.LANCZOS), ((W + 8) * S, 0))
out.save(OUT)
print(OUT, out.size)