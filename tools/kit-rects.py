# -*- coding: utf-8 -*-
"""Ideal CSS rect for every cut piece (= its padded PNG box in sheet px), plus
measurements of the few things that are not cut."""
from PIL import Image

D = r"D:\shelem\استایل جدید"
SHEET = D + r"\Gemini_Generated_Image (7).png"
PAD = 8
W_SHEET = 756.0
W_CSS = 432.0
K = W_SHEET / W_CSS      # 1.75 sheet px per CSS px

PIECES = {
    't-ic-back.png':     (18, 36, 88, 106),
    't-ic-gear.png':     (104, 36, 174, 106),
    't-ic-mic-off.png':  (18, 120, 88, 190),
    't-ic-cam-off.png':  (104, 120, 174, 190),
    't-info-card.png':   (203, 12, 550, 208),
    't-chip-coins.png':  (566, 26, 754, 88),
    't-btn-hokm.png':    (25, 1005, 194, 1081),
    't-btn-pass.png':    (552, 1005, 734, 1081),
    't-msgbar.png':      (320, 1264, 750, 1330),
    't-ic-chatmic.png':  (26, 1268, 82, 1324),
    't-ic-chatcam.png':  (100, 1268, 157, 1324),
    't-ic-smile.png':    (174, 1267, 231, 1324),
    't-ic-gift.png':     (249, 1267, 306, 1324),
    't-gold-label.png':  (490, 862, 624, 908),
    't-coin-disc.png':   (688, 28, 742, 82),
    't-tether-disc.png': (688, 106, 742, 160),
    't-seat-ring.png':   (279, 208, 477, 406),
    't-mic-round.png':   (425, 374, 459, 408),
    't-level-32.png':    (297, 374, 331, 408),
    't-level-18.png':    (35, 661, 69, 695),
    't-level-21.png':    (558, 661, 592, 695),
    't-level-24.png':    (288, 947, 322, 981),
}

print("piece                  png box (sheet px)        CSS px           fractions of W (432)")
for name, (x0, y0, x1, y1) in PIECES.items():
    px0, py0 = max(0, x0 - PAD), max(0, y0 - PAD)
    px1, py1 = min(756, x1 + PAD), min(1344, y1 + PAD)
    w, h = px1 - px0, py1 - py0
    css = (px0 / K, py0 / K, w / K, h / K)
    fr = (px0 / W_SHEET, py0 / W_SHEET, w / W_SHEET, h / W_SHEET)
    print("%-22s (%4d,%4d)-(%4d,%4d)  %6.1f %6.1f %6.1f %6.1f   %s"
          % (name, px0, py0, px1, py1, css[0], css[1], css[2], css[3],
             " ".join("%.4f" % f for f in fr)))

im = Image.open(SHEET).convert("RGB")
px = im.load()


def notbg(r, g, b):
    l = (r + g + b) / 3.0
    return not (95 < l < 205 and max(r, g, b) - min(r, g, b) < 26)


def bbox(x0, y0, x1, y1, pred=notbg):
    xs = []; ys = []
    for y in range(y0, y1):
        for x in range(x0, x1):
            if pred(*px[x, y]):
                xs.append(x); ys.append(y)
    if not xs:
        print("   no pixels")
        return
    print("   bbox (%d,%d)-(%d,%d)  w=%d h=%d   CSS x=%.1f y=%.1f w=%.1f h=%.1f"
          % (min(xs), min(ys), max(xs) + 1, max(ys) + 1, max(xs) + 1 - min(xs),
             max(ys) + 1 - min(ys), min(xs) / K, min(ys) / K,
             (max(xs) + 1 - min(xs)) / K, (max(ys) + 1 - min(ys)) / K))


print("\nhokm button (window x 5..240, y 950..1140):"); bbox(5, 950, 240, 1140)
print("pass button (window x 500..756, y 950..1140):"); bbox(500, 950, 756, 1140)
print("top seat ring (window x 250..520, y 214..470):"); bbox(250, 214, 520, 470)
print("own ring (window x 250..520, y 740..1010):"); bbox(250, 740, 520, 1010)

green = lambda r, g, b: g - max(r, b) > 25
print("hokm button GREEN only:"); bbox(5, 950, 240, 1140, green)
print("pass button GREEN only:"); bbox(500, 950, 756, 1140, green)
