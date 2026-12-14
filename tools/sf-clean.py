from PIL import Image

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
S = 5
x0, y0, x1, y1 = 80, 380, 200, 471
for name in ("sf-silver-clean", "sf-gold-clean"):
    im = Image.open(base + "\\" + name + ".png").convert("RGBA")
    crop = im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * S, (y1 - y0) * S), Image.NEAREST)
    bg = Image.new("RGB", crop.size, (255, 0, 255))
    bg.paste(crop, (0, 0), crop)
    bg.save(r"D:\shelem\.psd-new\clean-" + name + ".png")

# his level discs, side by side at 5x
discs = [Image.open(base + "\\t-level-%d.png" % n).convert("RGBA") for n in (18, 21, 24, 32)]
w, h = discs[0].size
sheet = Image.new("RGB", (w * S * 4, h * S), (40, 40, 40))
for i, d in enumerate(discs):
    sheet.paste(d.resize((w * S, h * S), Image.LANCZOS), (i * w * S, 0), d.resize((w * S, h * S), Image.LANCZOS))
sheet.save(r"D:\shelem\.psd-new\discs.png")
print("disc size", w, h, "sheet", sheet.size)
