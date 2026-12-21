"""Verify the PSD layer extraction: composite the layers and compare with the
exported sample render, then build a labelled contact sheet."""
import sys, os
sys.path.insert(0, "D:\\shelem\\tools")
import numpy as np
from PIL import Image, ImageDraw
from psd_read import read_psd_layers

D = "D:\\shelem\\\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f"
OUT = "D:\\shelem\\.psd-new"
layers, (W, H) = read_psd_layers(os.path.join(D, "frame.psd"))

canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
for L in layers:                      # record 0 = 'Background' = the bottom layer
    canvas.alpha_composite(L["image"], L["offset"])
canvas.save(os.path.join(OUT, "frame-composite.png"))

sample = Image.open(os.path.join(D, "frame.png")).convert("RGBA")
print("sample", sample.size, "alpha", np.asarray(sample)[:, :, 3].min(),
      np.asarray(sample)[:, :, 3].mean())

def on_white(im):
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    bg.alpha_composite(im)
    return np.asarray(bg.convert("RGB"), dtype=np.float32)

a = on_white(canvas)
b = on_white(sample.resize((W, H)))
d = np.abs(a - b).max(axis=2)
print("composite vs frame.png (on white): mean %.2f  px>40 %d  (of %d)"
      % (d.mean(), int((d > 40).sum()), d.size))
Image.fromarray(np.clip(d * 3, 0, 255).astype(np.uint8)).save(
    os.path.join(OUT, "frame-composite-diff.png"))

# labelled contact sheet
Z = 0.34
cell = int(W * Z)
cols, rows = 5, 4
sheet = Image.new("RGB", (cols * cell, rows * cell), (26, 26, 30))
dr = ImageDraw.Draw(sheet)
for i, L in enumerate(layers):
    im = L["image"].copy()
    bb = im.getchannel("A").getbbox()
    if bb:
        im = im.crop(bb)
    sc = min((cell - 22) / max(im.width, 1), (cell - 22) / max(im.height, 1), 4.0)
    im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))), Image.LANCZOS)
    bg = Image.new("RGB", (cell, cell), (70, 70, 78))
    bg.paste(im, ((cell - im.width) // 2, 20 + (cell - 20 - im.height) // 2), im)
    x, y = (i % cols) * cell, (i // cols) * cell
    sheet.paste(bg, (x, y))
    dr.rectangle([x, y, x + cell - 1, y + cell - 1], outline=(255, 0, 255))
    dr.text((x + 5, y + 5), "%02d %s" % (i, L["name"][:24]), fill=(255, 255, 0))
sheet.save(os.path.join(OUT, "frame-sheet.png"))
print("wrote frame-sheet.png", sheet.size, "and frame-composite.png")
