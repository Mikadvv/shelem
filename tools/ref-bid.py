import os
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference"
OUT = "D:\\shelem\\.psd-new"

def crop(src, box, out, scale=1.0):
    im = Image.open(os.path.join(REF, src)).convert("RGB")
    c = im.crop(box)
    if scale != 1.0:
        c = c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS)
    c.save(os.path.join(OUT, out))
    print(out, c.width, c.height)

crop("03-auction-150.png", (0, 820, 1080, 1500), "ref-sheet-a.png", 1.35)
crop("03-auction-150.png", (0, 1450, 1080, 2150), "ref-sheet-b.png", 1.35)
crop("03-auction-150.png", (0, 1180, 1080, 1450), "ref-stepper.png", 1.35)
