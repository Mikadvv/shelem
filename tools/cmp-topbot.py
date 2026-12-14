# -*- coding: utf-8 -*-
"""Sheet 8 (lobby) top band / bottom bar  vs  the live lobby at 430 CSS px.

Sheet is 756x1344; the live capture is 860x1864 (2x CSS). Every live band is
cropped in CSS px so the two can be put side by side at the same width.
"""
import os
from PIL import Image, ImageDraw, ImageFont

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
LIVE = r"D:\shelem\docs\screens\lobby-live-430.png"
OUT = r"D:\shelem\docs\screens"

sheet = Image.open(SHEET).convert("RGBA")
live = Image.open(LIVE).convert("RGBA")
SW, SH = sheet.size
LW, LH = live.size
scale = LW / 430.0                      # live image px per CSS px
print("sheet", sheet.size, "live", live.size, "scale", scale)

BW = 860                                # both panels are shown at this width


def panel(img):
    w, h = img.size
    return img.resize((BW, max(1, round(h * BW / w))), Image.LANCZOS)


def bg_for(img):
    """flatten onto a mid grey so the transparent sheet shows its real shape"""
    out = Image.new("RGBA", img.size, (28, 28, 32, 255))
    out.alpha_composite(img)
    return out.convert("RGB")


def style(img, box=None):
    if img.mode == "RGBA":
        img = bg_for(img)
    else:
        img = img.convert("RGB")
    if box:
        img = img.crop(box)
    return panel(img)


def row(name, sheet_box, live_css_box, note):
    s = style(sheet, sheet_box)
    l = style(live, (int(live_css_box[0] * scale), int(live_css_box[1] * scale),
                     int(live_css_box[2] * scale), int(live_css_box[3] * scale)))
    H = max(s.size[1], l.size[1])
    c = Image.new("RGB", (BW * 2 + 40, H + 44), (14, 14, 18))
    d = ImageDraw.Draw(c)
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 20)
    except Exception:
        f = ImageFont.load_default()
    d.text((10, 10), "SHEET 8  " + name, font=f, fill=(240, 214, 150))
    d.text((BW + 50, 10), "LIVE 430px  " + note, font=f, fill=(150, 220, 190))
    c.paste(s, (0, 44))
    c.paste(l, (BW + 40, 44))
    return c


# sheet y 0..170 carries the medal + both bars; 1174..1344 the five nav marks
top = row("top band", (0, 0, SW, 170), (0, 0, 430, 170), "top band (CSS y 0-170)")
top.save(os.path.join(OUT, "cmp-lobby-top.png"))

bot = row("bottom bar", (0, 1174, SW, 1344), (0, 830, 430, 932), "bottom bar (CSS y 830-932)")
bot.save(os.path.join(OUT, "cmp-lobby-bottom.png"))

print("wrote", os.path.join(OUT, "cmp-lobby-top.png"), top.size)
print("wrote", os.path.join(OUT, "cmp-lobby-bottom.png"), bot.size)
