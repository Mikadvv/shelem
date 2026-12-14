# The owner's own bottom bar (mz-bar.png) has the four round switch buttons baked
# into it: mic, camera, smiley, gift — clean, unslashed, i.e. their ON drawing.
# His top-bar mic/cam layers are the OFF drawing (dark square + red slash), so the
# ON state needs its own file: crop each circle out of the bar at exactly the
# rectangle it occupies, so the pair is his art on both sides of the switch.
from PIL import Image

SRC = r"D:\shelem\backend\cmd\play\web\assets\ui-miz\mz-bar.png"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui-miz"

BAR = Image.open(SRC).convert("RGBA")
W, H = BAR.size
print("bar", W, H)

# the four squares, measured on the art: 50x50 at y16..66, x 385/451/517/583
BOXES = {
    "mic":  (385, 16, 435, 66),
    "cam":  (451, 16, 501, 66),
    "smile": (517, 16, 567, 66),
    "gift": (583, 16, 633, 66),
}
for name, b in BOXES.items():
    crop = BAR.crop(b)
    # a corner pixel is the dark capsule; keep it as the button's own ground so the
    # ON icon looks like the top bar's OFF icon (same square, no slash)
    path = f"{OUT}\\mz-ic-{name}-on.png"
    crop.save(path)
    print(name, crop.size, "->", path)

# Sanity: how many distinct colours at the border (should be the dark ground)
for name, b in BOXES.items():
    c = BAR.crop(b)
    print(name, "corner", c.getpixel((2, 2)), "centre", c.getpixel((25, 25)))
