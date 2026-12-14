# contact sheet of the felt's own art, 3x, on mid grey so alpha reads
from PIL import Image, ImageDraw
import os

BASE = r"D:\shelem\backend\cmd\play\web\assets"
groups = [
    ("miz", ["mz-plaque.png","t-gold-label.png","mz-badge.png","mz-club.png"]),
    ("miz", ["mz-dot-on.png","mz-dot-off.png","mz-ic-mic.png","mz-ic-mic-on.png",
             "mz-ic-cam.png","mz-ic-cam-on.png","mz-ic-back.png","mz-ic-gear.png",
             "mz-ic-smile-on.png","mz-ic-gift-on.png"]),
    ("t",   ["t-seat-ring.png","t-mic-round.png","t-level-18.png","t-level-21.png",
             "t-level-24.png","t-level-32.png"]),
    ("t",   ["t-btn-hokm.png","t-btn-pass.png","t-chip-coins.png","t-chip-usd.png",
             "t-coin-disc.png","t-tether-disc.png"]),
    ("t",   ["t-msgbar.png","t-ic-chatmic.png","t-ic-chatcam.png","t-ic-smile.png",
             "t-ic-gift.png","t-ic-back.png","t-ic-gear.png","t-ic-mic-off.png",
             "t-ic-cam-off.png"]),
]

Z = 3
COLS = 4
PAD = 24
CELL = 320
rows = []
for folder, names in groups:
    rows.append([(folder, n) for n in names])

cells = []
for r in rows:
    for f, n in r:
        p = os.path.join(BASE, "ui-" + f, n)
        if not os.path.exists(p):
            cells.append((n + " MISSING", Image.new("RGBA", (CELL, CELL // 2), (200, 60, 60, 255))))
            continue
        im = Image.open(p).convert("RGBA")
        w, h = im.size
        s = min(CELL / max(w, 1), CELL / max(h, 1), Z)
        im = im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS)
        tile = Image.new("RGBA", (CELL, CELL), (150, 150, 150, 255))
        tile.alpha_composite(im, ((CELL - im.width) // 2, (CELL - im.height) // 2))
        d = ImageDraw.Draw(tile)
        d.text((6, 6), n.replace(".png", ""), fill=(20, 20, 20, 255))
        d.text((6, 20), "%dx%d" % (w, h), fill=(90, 90, 90, 255))
        cells.append((n, tile))

cols = COLS
rowsN = (len(cells) + cols - 1) // cols
sheet = Image.new("RGBA", (cols * CELL, rowsN * CELL), (120, 120, 120, 255))
for i, (n, tile) in enumerate(cells):
    sheet.alpha_composite(tile.convert("RGBA"), ((i % cols) * CELL, (i // cols) * CELL))
out = r"D:\shelem\.psd-new\asset-sheet.png"
sheet.convert("RGB").save(out)
print(out, sheet.size, [n for n, _ in cells])
