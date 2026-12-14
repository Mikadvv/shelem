"""Does each stretched frame plate carry its corner art on the same side as the mock?

    python tools/pf-plate-cmp.py

Rows: mock card crop | the same plate stretched to the mock card's box.
"""
from PIL import Image, ImageDraw

KIT = "backend/cmd/play/web/assets/ui-p/"
MOCK = ".psd-new/mock-profile.jpg"
ROWS = [
    ("hero", "pf-f-hero.png", (30, 84, 430, 259)),
    ("wallet", "pf-f-wide.png", (30, 272, 430, 375)),
    ("game", "pf-f-card.png", (30, 399, 430, 501)),
    ("cell", "pf-f-box.png", (38, 425, 128, 495)),
]
Z = 1.7
mock = Image.open(MOCK).convert("RGB")
pad = 8
rows = []
for name, plate, (x0, y0, x1, y1) in ROWS:
    w, h = x1 - x0, y1 - y0
    m = mock.crop((x0, y0, x1, y1))
    p = Image.open(KIT + plate).convert("RGBA")
    plate_bg = Image.new("RGB", (w, h), (12, 40, 48))
    p = p.resize((w, h), Image.LANCZOS)
    plate_bg.paste(p, (0, 0), p)
    row = Image.new("RGB", (w * 2 + 6, h), (30, 30, 30))
    row.paste(m, (0, 0))
    row.paste(plate_bg, (w + 6, 0))
    ImageDraw.Draw(row).line([(w + 3, 0), (w + 3, h)], fill=(255, 120, 120), width=2)
    rows.append((name, row))

W = max(r.width for _, r in rows)
H = sum(r.height for _, r in rows) + pad * (len(rows) - 1)
canvas = Image.new("RGB", (W, H), (24, 24, 24))
y = 0
for name, r in rows:
    canvas.paste(r, (0, y))
    ImageDraw.Draw(canvas).text((4, y + 3), name, fill=(255, 230, 140))
    y += r.height + pad
canvas = canvas.resize((round(canvas.width * Z), round(canvas.height * Z)), Image.LANCZOS)
canvas.save(".psd-new/plate-cmp.jpg", quality=88)
print(canvas.size)
