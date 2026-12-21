from PIL import Image, ImageDraw, ImageFont

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
FONT = r"D:\shelem\backend\cmd\play\web\assets\fonts\Vazirmatn-Bold.ttf"

ARTW, ART_H = 415, 471          # art canvas
ELEMW = 124.0                   # frame element width at --W = 430
W_UNIT = 430.0                  # --W value used in the browser
K = ARTW / ELEMW                # art px per element px  (= 3.347)
COLOR = (109, 74, 18)

# candidate (label, font-size in --W units, centre x art, centre y art)
cands = [
    ("A .0506 cur", 0.05064, 133, 437),
    ("B .0400", 0.0400, 133, 437),
    ("C .0345", 0.0345, 133, 437),
    ("D .0300", 0.0300, 133, 437),
    ("E .0345 y432", 0.0345, 133, 432),
    ("F .0345 y442", 0.0345, 133, 442),
    ("G .0320 x131", 0.0320, 131, 437),
    ("H .0360", 0.0360, 133, 437),
]

x0, y0, x1, y1 = 70, 378, 205, 471
S = 4
tile_w, tile_h = (x1 - x0) * S, (y1 - y0) * S
cols, rows = 4, 2
sheet = Image.new("RGB", (tile_w * cols, tile_h * rows), (30, 30, 30))
sd = ImageDraw.Draw(sheet)

for i, (label, fs, cx, cy) in enumerate(cands):
    art = Image.open(base + "\\sf-silver.png").convert("RGBA")
    d = ImageDraw.Draw(art)
    fpx = fs * W_UNIT * K                     # art-space font size
    font = ImageFont.truetype(FONT, int(round(fpx)))
    txt = "۳۲"
    bb = d.textbbox((0, 0), txt, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    # centre the ink box on (cx, cy) the way flex centring would
    px = cx - tw / 2 - bb[0]
    py = cy - th / 2 - bb[1]
    d.text((px, py), txt, font=font, fill=COLOR)
    d.line([(cx - 6, cy), (cx + 6, cy)], fill=(255, 0, 0), width=1)
    d.line([(cx, cy - 6), (cx, cy + 6)], fill=(255, 0, 0), width=1)
    crop = art.crop((x0, y0, x1, y1)).resize((tile_w, tile_h), Image.NEAREST)
    bg = Image.new("RGB", crop.size, (255, 0, 255))
    bg.paste(crop, (0, 0), crop)
    bx, by = (i % cols) * tile_w, (i // cols) * tile_h
    sheet.paste(bg, (bx, by))
    td = ImageDraw.Draw(sheet)
    td.text((bx + 6, by + 4), label, fill=(255, 255, 0))
    td.text((bx + 6, by + 18), "fs=%.4fW %.1fpx  art %.0fpx" % (fs, fs * W_UNIT, fpx), fill=(255, 255, 0))
sheet.save(r"D:\shelem\.psd-new\level-cands.png")
print("sheet", sheet.size, "tile", (tile_w, tile_h), "art px per element px", round(K, 3))
