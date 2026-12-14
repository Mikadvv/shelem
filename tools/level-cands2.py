from PIL import Image, ImageDraw, ImageFont
import numpy as np

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
FONT = r"D:\shelem\backend\cmd\play\web\assets\fonts\Vazirmatn-Bold.ttf"
AS, DS = 1.03, 0.54          # Vazirmatn ascent/descent per em
COLOR = (109, 74, 18)
STAR = (133.0, 436.0)        # art px, measured centre
W_UNIT, ELEMW, ARTW = 430.0, 124.0, 415.0
K = ARTW / ELEMW

# (label, art font px, centre offset in art px)
cands = [
    ("F36", 36, 0), ("F40", 40, 0), ("F44", 44, 0), ("F48", 48, 0),
    ("F40 y+4", 40, 4), ("F44 y+4", 44, 4), ("F44 gold", 44, 4), ("F40 gold", 40, 4),
]
x0, y0, x1, y1 = 78, 386, 198, 471
S = 4
tw, th = (x1 - x0) * S, (y1 - y0) * S
cols, rows = 4, 2
sheet = Image.new("RGB", (tw * cols, th * rows), (30, 30, 30))
sd = ImageDraw.Draw(sheet)
for i, (label, fart, dy) in enumerate(cands):
    art = Image.open(base + "\\" + ("sf-gold.png" if "gold" in label else "sf-silver.png")).convert("RGBA")
    d = ImageDraw.Draw(art)
    f = ImageFont.truetype(FONT, fart)
    txt = "۳۲"
    adv = d.textlength(txt, font=f)
    cx, cy = STAR[0], STAR[1] + dy
    baseline = cy - fart * 0.5 + fart * (0.5 + (AS - DS) / 2.0)
    d.text((cx - adv / 2, baseline), txt, font=f, fill=COLOR, anchor="ls")
    d.line([(cx - 5, cy), (cx + 5, cy)], fill=(255, 0, 0), width=1)
    d.line([(cx, cy - 5), (cx, cy + 5)], fill=(255, 0, 0), width=1)
    crop = art.crop((x0, y0, x1, y1)).resize((tw, th), Image.NEAREST)
    bg = Image.new("RGB", crop.size, (255, 0, 255))
    bg.paste(crop, (0, 0), crop)
    bx, by = (i % cols) * tw, (i // cols) * th
    sheet.paste(bg, (bx, by))
    td = ImageDraw.Draw(sheet)
    ew = fart / K
    td.text((bx + 6, by + 4), "%s  art%dpx = %.1f css px = %.4fW" % (label, fart, ew, ew / W_UNIT), fill=(255, 255, 0))
sheet.save(r"D:\shelem\.psd-new\level-cands2.png")
print("sheet", sheet.size)
