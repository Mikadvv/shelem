# -*- coding: utf-8 -*-
"""Sheet 9 (table select) vs the live table-select screen.

`.s-stage` is the sheet's own coordinate space scaled to `--S` px of screen
width, and at a 430px phone `--S` is exactly 430.  So the sheet maps to the
live screen at 430/756, and the two images can be laid side by side pixel for
pixel once the sheet is resized to the live width.
"""
import os
from PIL import Image, ImageDraw, ImageFont

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (9).png"
LIVE = r"D:\shelem\docs\screens\desk-tables.png"
OUT = r"D:\shelem\docs\screens"

sheet = Image.open(SHEET).convert("RGBA")
live = Image.open(LIVE).convert("RGBA")
LW, LH = live.size                 # 860 x 1864  (2x css)
scale = LW / 430.0
sheet_stage_h = round(sheet.size[1] * LW / sheet.size[0])   # 1344 -> at 860 wide
print("sheet", sheet.size, "-> stage", (LW, sheet_stage_h), "live", live.size)

bg = Image.new("RGBA", sheet.size, (18, 24, 30, 255))
bg.alpha_composite(sheet)
sheet = bg.convert("RGB")
live_rgb = live.convert("RGB")


def label(img, text, colour=(240, 214, 150)):
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 20)
    except Exception:
        f = ImageFont.load_default()
    c = Image.new("RGB", (img.size[0], img.size[1] + 40), (12, 12, 16))
    c.paste(img, (0, 40))
    ImageDraw.Draw(c).text((10, 10), text, font=f, fill=colour)
    return c


s = label(sheet.resize((LW, sheet_stage_h), Image.LANCZOS), "SHEET 9")
l = label(live_rgb.crop((0, 0, LW, sheet_stage_h)), "LIVE 430px  table select")
out = Image.new("RGB", (LW * 2 + 40, max(s.size[1], l.size[1])), (10, 10, 14))
out.paste(s, (0, 0))
out.paste(l, (LW + 40, 0))
out.save(os.path.join(OUT, "cmp-tables.png"))
print("cmp-tables.png", out.size)

# a close-up of the first panel of each half
box = (0, int(sheet_stage_h * 0.455), LW, int(sheet_stage_h * 0.63))
sc = sheet.resize((LW, sheet_stage_h), Image.LANCZOS).crop(box)
lc = live_rgb.crop(box)
z = 2
sc = sc.resize((sc.size[0] * z, sc.size[1] * z), Image.LANCZOS)
lc = lc.resize((lc.size[0] * z, lc.size[1] * z), Image.LANCZOS)
hp = max(sc.size[1], lc.size[1])
zoom = Image.new("RGB", (sc.size[0] * 2 + 40, hp + 40), (10, 10, 14))
zoom.paste(sc, (0, 40))
zoom.paste(lc, (sc.size[0] + 40, 40))
d = ImageDraw.Draw(zoom)
try:
    f = ImageFont.truetype("C:/Windows/Fonts/tahoma.ttf", 20)
except Exception:
    f = ImageFont.load_default()
d.text((10, 10), "SHEET 9  bronze panel", font=f, fill=(240, 214, 150))
d.text((sc.size[0] + 50, 10), "LIVE  bronze panel", font=f, fill=(150, 220, 190))
zoom.save(os.path.join(OUT, "cmp-tables-panel.png"))
print("cmp-tables-panel.png", zoom.size)
