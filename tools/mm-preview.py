"""Preview the matchmaking screen the way the CSS will draw it: the felt ground,
the sheet-10 cuts at their stage fractions, and the live-text zones outlined."""
from PIL import Image, ImageDraw

A = r"D:\shelem\backend\cmd\play\web\assets"
W, H = 430, 932

ground = Image.open(A + r"\ui-t\t-ground-sheet.jpg").convert("RGB").resize((W, H), Image.LANCZOS)
out = ground.copy()

# the dusk wash of .mm::before
wash = Image.new("RGB", (W, H))
for y in range(H):
    t = y / H
    if t < 0.40:
        a = 0.50 + (0.34 - 0.50) * (t / 0.40)
    else:
        a = 0.34 + (0.56 - 0.34) * ((t - 0.40) / 0.60)
    dark = (7, 11, 20)
    for x in range(W):
        r, g, b = out.getpixel((x, y))
        wash.putpixel((x, y), (int(r * (1 - a) + dark[0] * a), int(g * (1 - a) + dark[1] * a), int(b * (1 - a) + dark[2] * a)))
out = wash

# (file, sheet x0, sheet x1, sheet y0, sheet y1, aspect w/h)
pieces = [
    ("m-badge", 2, 114, 2, 120, 112, 118),
    ("m-header", 225, 756, 0, 172, 531, 172),
    ("m-ring", 36, 730, 197, 955, 694, 758),
    ("m-invite", 189, 566, 981, 1054, 377, 73),
    ("m-chatbar", 192, 564, 1067, 1133, 372, 66),
    ("m-leave", 181, 574, 1137, 1232, 393, 95),
    ("m-send", 189, 566, 1243, 1318, 377, 75),
]
boxes = {}
for name, x0, x1, y0, y1, cw, ch in pieces:
    left = x0 / 756 * W
    top = y0 / 1344 * H
    if name == "m-ring":
        top = 0.18 * H          # the slack is split around the ring (see mm.css)
    bw = (x1 - x0) / 756 * W
    bh = bw * ch / cw
    p = Image.open(A + "\\ui-m\\" + name + ".png").convert("RGBA").resize((max(1, int(round(bw))), max(1, int(round(bh)))), Image.LANCZOS)
    out.paste(p, (int(round(left)), int(round(top))), p)
    boxes[name] = (left, top, bw, bh)

# the live-text zones (title inside the header, sub inside the header, code in
# the invite bar, the chat line, and the ready hit area) as thin outlines
d = ImageDraw.Draw(out)
def zone(parent, l, t, w, h, colour):
    pl, pt, pw, ph = boxes[parent]
    box = [pl + l * pw, pt + t * ph, pl + (l + w) * pw, pt + (t + h) * ph]
    d.rectangle(box, outline=colour)
    return box

zone("m-header", .263654, .151163, .536723, .50, (255, 0, 255))
zone("m-header", .22, .72, .76, .21, (0, 255, 255))
zone("m-invite", .24, .16, .58, .68, (255, 0, 0))
zone("m-chatbar", .04, .08, .72, .84, (0, 255, 0))
b = zone("m-ring", (42.06349 * 756 / 100 - 36) / 694, (67.70833 * 1344 / 100 - 197) / 758,
         (11.37566 * 756 / 100) / 694, ((11.37566 * 756 / 100) * 35 / 86) / 758, (255, 255, 0))

for k, v in boxes.items():
    print(k, [round(x) for x in v])

out.save(r"D:\shelem\docs\screens\mm-preview.png")
print("saved", out.size)
