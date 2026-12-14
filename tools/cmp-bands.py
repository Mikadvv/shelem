from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
CAP = r"D:\shelem\docs\screens\lobby-430.png"
OUT = r"D:\shelem\.psd-new\cmp-bands.png"

sheet = Image.open(SHEET).convert("RGBA")
bg = Image.new("RGBA", sheet.size, (24, 60, 52, 255))
sheet = Image.alpha_composite(bg, sheet).convert("RGB")
cap = Image.open(CAP).convert("RGB").resize((430, 932), Image.LANCZOS)

s = 430 / 756


def sheet_band(y0, y1):
    return sheet.crop((0, y0, 756, y1)).resize((430, round((y1 - y0) * s)), Image.LANCZOS)


def app_band(y1, h):
    return cap.crop((0, y1 - h, 430, y1))


bands = [
    ("TOP", sheet_band(0, 200), (0, round(200 * s))),
    ("BOTTOM", sheet_band(1200, 1344), (932 - round(144 * s), 932)),
]

tiles = []
for name, sb, (a0, a1) in bands:
    ab = cap.crop((0, a0, 430, a1))
    h = sb.height
    row = Image.new("RGB", (430 * 2 + 6, h), (255, 0, 255))
    row.paste(sb, (0, 0))
    row.paste(ab, (436, 0))
    tiles.append((name, row))

Wt = 430 * 2 + 6
Ht = sum(t.height for _, t in tiles) + 12 * len(tiles)
canvas = Image.new("RGB", (Wt, Ht), (255, 0, 255))
y = 0
for name, t in tiles:
    canvas.paste(t, (0, y))
    y += t.height + 12
canvas = canvas.resize((Wt * 2, Ht * 2), Image.NEAREST)
canvas.save(OUT)
print("wrote", OUT, canvas.size)
