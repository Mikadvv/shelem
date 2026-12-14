from PIL import Image, ImageDraw, ImageFont

base = r"D:\shelem\backend\cmd\play\web\assets\ui-t"
S = 5
x0, y0, x1, y1 = 80, 380, 200, 471
W2, H2 = (x1 - x0) * S, (y1 - y0) * S
pad = 34
for name in ("sf-silver", "sf-gold"):
    im = Image.open(base + "\\" + name + ".png").convert("RGBA")
    crop = im.crop((x0, y0, x1, y1)).resize((W2, H2), Image.NEAREST)
    bg = Image.new("RGB", (W2 + pad, H2 + pad), (255, 0, 255))
    bg.paste(crop, (pad, pad), crop)
    d = ImageDraw.Draw(bg)
    for gx in range(x0, x1 + 1):
        if gx % 10 == 0:
            px = pad + (gx - x0) * S
            d.line([(px, pad), (px, pad + H2)], fill=(255, 0, 0) if gx % 50 == 0 else (255, 255, 255), width=1)
            if gx % 20 == 0:
                d.text((px - 12, 4), str(gx), fill=(255, 255, 0))
    for gy in range(y0, y1 + 1):
        if gy % 10 == 0:
            py = pad + (gy - y0) * S
            d.line([(pad, py), (pad + W2, py)], fill=(255, 0, 0) if gy % 50 == 0 else (255, 255, 255), width=1)
            if gy % 20 == 0:
                d.text((2, py - 5), str(gy), fill=(255, 255, 0))
    bg.save(r"D:\shelem\.psd-new\grid2-" + name + ".png")
    print(name, bg.size)
