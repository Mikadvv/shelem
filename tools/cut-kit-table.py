"""Cut the reusable pieces out of the owner's current table sheet.

Source: D:\\shelem\\استایل جدید\\Gemini_Generated_Image (7).png   (756x1344)
Out:    backend\\cmd\\play\\web\\assets\\ui-t\\

The sheet sits on a flat light-grey ground (luma ~119..140).  Every piece is
cut by flooding that ground in from the crop's border, so a cream glyph *inside*
a dark button survives while the grey *around* it does not.

    python tools/cut-kit-table.py            # cut everything + contact sheet
    python tools/cut-kit-table.py --list     # just print the detected boxes
"""
import collections
import os
import shutil
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC = r'D:\shelem\استایل جدید\Gemini_Generated_Image (7).png'
GROUND_SRC = r'D:\shelem\استایل جدید\Gemini_Generated_Image (1).jpeg'
OUT = r'D:\shelem\backend\cmd\play\web\assets\ui-t'

im = Image.open(SRC).convert('RGB')
W, H = im.size
PAD = 8


def key(box, tol=34, circle=None, feather=0.7, use_key=True):
    """Crop `box`, key the flat ground out of it, return RGBA."""
    x0, y0, x1, y1 = box
    x0 -= PAD
    y0 -= PAD
    x1 += PAD
    y1 += PAD
    x0 = max(0, x0)
    y0 = max(0, y0)
    x1 = min(W, x1)
    y1 = min(H, y1)
    crop = im.crop((x0, y0, x1, y1))
    w, h = crop.size
    px = crop.load()

    if not use_key:
        return crop.convert('RGBA')

    border = ([px[x, 0] for x in range(w)] + [px[x, h - 1] for x in range(w)] +
              [px[0, y] for y in range(h)] + [px[w - 1, y] for y in range(h)])
    border.sort(key=lambda p: p[0] + p[1] + p[2])
    g = border[len(border) // 2]

    def near(p):
        return (max(abs(p[0] - g[0]), abs(p[1] - g[1]), abs(p[2] - g[2])) <= tol)

    bg = bytearray(w * h)
    dq = collections.deque()
    for x in range(w):
        for y in (0, h - 1):
            if not bg[y * w + x] and near(px[x, y]):
                bg[y * w + x] = 1
                dq.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not bg[y * w + x] and near(px[x, y]):
                bg[y * w + x] = 1
                dq.append((x, y))
    while dq:
        x, y = dq.popleft()
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and not bg[ny * w + nx] and near(px[nx, ny]):
                    bg[ny * w + nx] = 1
                    dq.append((nx, ny))

    a = Image.new('L', (w, h), 0)
    ap = a.load()
    for y in range(h):
        for x in range(w):
            if bg[y * w + x]:
                ap[x, y] = 0
            else:
                d = max(abs(px[x, y][k] - g[k]) for k in range(3))
                ap[x, y] = 255 if d >= tol else int(255.0 * d / tol)
    if feather:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    if circle:
        cx, cy, r = circle
        m = Image.new('L', (w, h), 0)
        ImageDraw.Draw(m).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
        m = m.filter(ImageFilter.GaussianBlur(1.1))
        a = ImageChops.multiply(a, m)
    out = crop.convert('RGBA')
    out.putalpha(a)
    return out


# ---------------------------------------------------------------- the pieces
# Boxes are measured off the sheet (dark-blob + run detection), not guessed:
# the 2x2 control cluster is 2 columns of 70px at x 18 / 104 and 2 rows at
# y 36 / 120; the seat ring is a 99px circle centred (378,307); a level
# roundel is a 34px disc, and the mic button another one, 128px apart.
PIECES = {
    't-ic-back.png':     ((18, 36, 88, 106), {}),
    't-ic-gear.png':     ((104, 36, 174, 106), {}),
    't-ic-mic-off.png':  ((18, 120, 88, 190), {}),
    't-ic-cam-off.png':  ((104, 120, 174, 190), {}),
    't-info-card.png':   ((203, 12, 550, 208), {}),
    't-chip-coins.png':  ((566, 26, 754, 88), {}),
    't-chip-usd.png':    ((574, 100, 754, 170), {}),
    't-btn-hokm.png':    ((25, 1005, 194, 1081), {}),
    't-btn-pass.png':    ((552, 1005, 734, 1081), {}),
    # the message bar sits on dark green ground of the same family as itself,
    # so nothing can be keyed out of it: it is cut as it stands.
    't-msgbar.png':      ((320, 1264, 750, 1330), {'use_key': False}),
    't-ic-chatmic.png':  ((26, 1268, 82, 1324), {'circle': (28, 28, 30)}),
    't-ic-chatcam.png':  ((100, 1268, 157, 1324), {'circle': (28, 28, 30)}),
    't-ic-smile.png':    ((174, 1267, 231, 1324), {'circle': (28, 28, 30)}),
    't-ic-gift.png':     ((249, 1267, 306, 1324), {'circle': (28, 28, 30)}),
    't-gold-label.png':  ((490, 862, 624, 908), {}),
    't-coin-disc.png':   ((688, 28, 742, 82), {'circle': (27, 27, 25)}),
    't-tether-disc.png': ((688, 106, 742, 160), {'circle': (27, 27, 25)}),
    't-seat-ring.png':   ((279, 208, 477, 406), {'circle': (107, 107, 104)}),
    't-mic-round.png':   ((425, 374, 459, 408), {'circle': (25, 25, 21)}),
    't-level-32.png':    ((297, 374, 331, 408), {'circle': (25, 25, 21)}),
    't-level-18.png':    ((35, 661, 69, 695), {'circle': (25, 25, 21)}),
    't-level-21.png':    ((558, 661, 592, 695), {'circle': (25, 25, 21)}),
    't-level-24.png':    ((288, 947, 322, 981), {'circle': (25, 25, 21)}),
}


def find_purple():
    """Where the four level roundels actually are (purple discs)."""
    px = im.load()
    seen = bytearray(W * H)
    boxes = []
    for y0 in range(H):
        for x0 in range(W):
            i = y0 * W + x0
            r, g, b = px[x0, y0]
            if seen[i] or not (b > 110 and b > g + 45 and r > g and g < 110):
                continue
            st = [(x0, y0)]
            seen[i] = 1
            mnx = mxx = x0
            mny = mxy = y0
            n = 0
            while st:
                x, y = st.pop()
                n += 1
                mnx = min(mnx, x)
                mxx = max(mxx, x)
                mny = min(mny, y)
                mxy = max(mxy, y)
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < W and 0 <= ny < H:
                            j = ny * W + nx
                            r2, g2, b2 = px[nx, ny]
                            if not seen[j] and b2 > 110 and b2 > g2 + 45 and r2 > g2 and g2 < 110:
                                seen[j] = 1
                                st.append((nx, ny))
            if n > 200:
                boxes.append((mnx, mny, mxx + 1, mxy + 1, n))
    boxes.sort(key=lambda b: b[1])
    return boxes


def main():
    os.makedirs(OUT, exist_ok=True)
    if '--list' in sys.argv:
        for b in find_purple():
            print('purple roundel x %d-%d y %d-%d  area %d  centre %d,%d r~%d'
                  % (b[0], b[2], b[1], b[3], b[4],
                     (b[0] + b[2]) // 2, (b[1] + b[3]) // 2, (b[2] - b[0]) // 2))
        return

    made = []
    for name, (box, kw) in PIECES.items():
        cut = key(box, **kw)
        cut.save(os.path.join(OUT, name))
        made.append(name)
        print('%-20s %s -> %dx%d' % (name, box, cut.size[0], cut.size[1]))

    # ground art: the green baize table the whole screen sits on
    shutil.copyfile(GROUND_SRC, os.path.join(OUT, 't-ground.jpg'))
    print('t-ground.jpg copied')

    # contact sheet on magenta, so the alpha can be judged at a glance
    cell = 150
    cols = 5
    rows = (len(made) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cell, rows * cell), (255, 0, 255))
    d = ImageDraw.Draw(sheet)
    for i, name in enumerate(made):
        p = Image.open(os.path.join(OUT, name)).convert('RGBA')
        s = min(cell - 8, p.size[0], p.size[1])
        p = p.resize((max(1, int(p.size[0] * s / max(p.size))), max(1, int(p.size[1] * s / max(p.size)))))
        cx = (i % cols) * cell + cell // 2
        cy = (i // cols) * cell + cell // 2
        sheet.paste(p, (cx - p.size[0] // 2, cy - p.size[1] // 2), p)
        d.text((i % cols * cell + 3, i // cols * cell + 3), name[2:-4], fill=(0, 0, 0))
    out = r'D:\shelem\docs\screens\t-cut-contact.png'
    sheet.save(out)
    print('contact sheet ->', out)


main()
