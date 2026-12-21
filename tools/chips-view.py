from PIL import Image, ImageDraw

im = Image.open(r"D:\shelem\.psd-new\state-play.png").convert("RGB")
print("shot", im.size)
# bands: under the partner frame, under the right seat, under the left seat, around my frame
bands = [("under part (s2)", (60, 236, 300, 300)), ("under right (s1)", (250, 420, 430, 480)),
         ("under left (s3)", (0, 420, 180, 480)), ("my frame + fan", (90, 600, 340, 800))]
S = 3
maxw = max(b[1][2] - b[1][0] for b in bands) * S
tiles = []
for label, box in bands:
    c = im.crop(box)
    c = c.resize((c.width * S, c.height * S), Image.LANCZOS)
    tiles.append((label, c))
sheet = Image.new("RGB", (maxw, sum(t[1].height + 20 for t in tiles)), (20, 20, 20))
d = ImageDraw.Draw(sheet)
y = 0
for label, c in tiles:
    d.text((4, y + 4), label, fill=(255, 240, 120))
    sheet.paste(c, (0, y + 20))
    y += c.height + 20
p = r"D:\shelem\.psd-new\chips-view.png"
sheet.save(p)
print("->", p, sheet.size)
