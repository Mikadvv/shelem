from PIL import Image

src = r"D:\shelem\استایل جدید\Gemini_Generated_Image (10).png"
im = Image.open(src).convert("RGBA")
W, H = im.size
rgb = im.convert("RGB")
alpha = im.split()[3]
print("alpha stats: min", min(alpha.getdata()), "max", max(alpha.getdata()))
ones = sum(1 for a in alpha.getdata() if a > 200)
print("opaque fraction", round(ones / (W * H), 3))

# alpha as greyscale, next to the RGB-only sheet
a = alpha.convert("RGB")
panel = Image.new("RGB", (W, H * 2 + 16), (0, 0, 0))
panel.paste(rgb, (0, 0))
panel.paste(a, (0, H + 16))
panel = panel.resize((int(W * 0.62), int((H * 2 + 16) * 0.62)), Image.LANCZOS)
panel.save(r"D:\shelem\docs\screens\m-alpha.png")
print(panel.size)

# what does the RGB look like in the biggest transparent area (ends of the sheet)?
for pt in [(10, 300), (700, 1000), (380, 600), (700, 400), (40, 1100), (380, 96)]:
    print(pt, "rgb", rgb.getpixel(pt), "a", alpha.getpixel(pt))
