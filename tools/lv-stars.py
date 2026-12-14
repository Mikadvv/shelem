from PIL import Image, ImageDraw

im = Image.open(r"D:\shelem\.psd-new\lv-live.png").convert("RGB")
print("shot", im.size)
# level boxes reported by the page: s1 (37,137,37,23) s2 (187,137,...) s3 (37,297,...)
spots = [("s1 silver 21", 37, 137), ("s2 silver 18", 187, 137), ("s3 gold 32", 37, 297)]
w, h, S = 96, 60, 6
tiles = []
for label, lx, ly in spots:
    cx, cy = lx + 18, ly + 11
    box = (cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2)
    c = im.crop(box).resize((w * S, h * S), Image.NEAREST)
    tiles.append((label, c))
sheet = Image.new("RGB", (w * S, (h * S + 22) * len(tiles)), (20, 20, 20))
d = ImageDraw.Draw(sheet)
for i, (label, c) in enumerate(tiles):
    y = i * (h * S + 22)
    sheet.paste(c, (0, y + 22))
    d.text((6, y + 6), label + "  (6x, star = level badge)", fill=(255, 240, 120))
p = r"D:\shelem\.psd-new\lv-stars.png"
sheet.save(p)
print("stars ->", p, sheet.size)
