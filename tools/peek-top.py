import os
from PIL import Image, ImageDraw

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
KIT = r"D:\shelem\backend\cmd\play\web\assets\ui-h"
OUT = r"D:\shelem\.psd-new"
sh = Image.open(SHEET).convert("RGB")

# 1) sheet top-right at 2x
crop = sh.crop((240, 0, 756, 180)).resize((516 * 2, 180 * 2), Image.LANCZOS)
crop.save(os.path.join(OUT, "s8-topright-2x.png"))

# 2) the kit pieces that sit in the top band, laid out with their boxes outlined
names = ["h-medal.png", "h-bar-coin.png", "h-bar-teth.png", "h-ic-gear.png", "h-ic-menu.png", "h-ic-bell.png"]
imgs = [Image.open(os.path.join(KIT, n)).convert("RGBA") for n in names]
W = sum(i.width for i in imgs) + 20 * len(imgs)
H = max(i.height for i in imgs) + 20
strip = Image.new("RGB", (W, H), (80, 80, 90))
x = 10
for n, im in zip(names, imgs):
    strip.paste(im, (x, 10), im)
    x += im.width + 20
strip = strip.resize((W * 2, H * 2), Image.NEAREST)
strip.save(os.path.join(OUT, "kit-top-strip-2x.png"))
print("ok", strip.size, crop.size)
