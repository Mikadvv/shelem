from PIL import Image

src = r"D:\shelem\استایل جدید\Gemini_Generated_Image (10).png"
im = Image.open(src).convert("RGBA")

def crop(box):
    return im.crop(box)

head = crop((0, 0, 756, 190))
bars = crop((0, 960, 756, 1344))
ts = crop((0, 690, 756, 960))

parts = [head, ts, bars]
W = 756
H = sum(p.height for p in parts) + 20 * (len(parts) - 1)
out = Image.new("RGBA", (W, H), (24, 24, 28, 255))
y = 0
for p in parts:
    out.paste(p, (0, y), p)
    y += p.height + 20
out = out.convert("RGB").resize((int(W * 1.35), int(H * 1.35)), Image.LANCZOS)
out.save(r"D:\shelem\docs\screens\m-strips.png")
print(out.size)
