import numpy as np
from PIL import Image, ImageDraw

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
OUT = r"D:\shelem\.psd-new"
im = Image.open(SHEET).convert("RGB")


def grid(x0, y0, x1, y1, scale, name, step=20, big=100):
    crop = im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * scale, (y1 - y0) * scale), Image.LANCZOS)
    d = ImageDraw.Draw(crop)
    for gx in range(x0 - x0 % step, x1 + 1, step):
        px = (gx - x0) * scale
        c = (255, 0, 0) if gx % big == 0 else (0, 120, 255)
        d.line([(px, 0), (px, crop.height)], fill=c, width=1)
        if gx % big == 0:
            d.text((px + 2, 2), str(gx), fill=(255, 0, 0))
    for gy in range(y0 - y0 % step, y1 + 1, step):
        py = (gy - y0) * scale
        c = (255, 0, 0) if gy % big == 0 else (0, 120, 255)
        d.line([(0, py), (crop.width, py)], fill=c, width=1)
        if gy % big == 0:
            d.text((2, py + 2), str(gy), fill=(255, 0, 0))
    p = f"{OUT}\\{name}.png"
    crop.save(p)
    print("wrote", p, crop.size)


grid(300, 0, 756, 190, 3, "grid-top")
grid(0, 1180, 756, 1344, 2, "grid-bottom")
grid(0, 0, 180, 190, 3, "grid-medal")
