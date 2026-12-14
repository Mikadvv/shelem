"""Crop a region of an image and stamp a labelled pixel grid on it.

Usage: python tools/xygrid.py <image> <out.png> x0,y0,x1,y1 [--step 20] [--scale 2]

Draws vertical lines every `step` px (magenta) and horizontal lines (cyan),
each labelled with its distance in ORIGINAL image pixels from the centre of
the crop, so a measurement can be read straight off a single screenshot.
"""
import sys
from PIL import Image, ImageDraw


def main():
    src, out = sys.argv[1], sys.argv[2]
    x0, y0, x1, y1 = (int(v) for v in sys.argv[3].split(","))
    step = int(sys.argv[sys.argv.index("--step") + 1]) if "--step" in sys.argv else 20
    sc = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 2.0

    im = Image.open(src).convert("RGB").crop((x0, y0, x1, y1))
    w, h = im.width, im.height
    im = im.resize((int(w * sc), int(h * sc)), Image.LANCZOS)
    d = ImageDraw.Draw(im)

    for x in range(0, w + 1, step):
        X = x * sc
        d.line([(X, 0), (X, im.height)], fill=(255, 0, 255), width=1)
        d.text((X + 2, 2), str(x0 + x), fill=(255, 0, 255))
    for y in range(0, h + 1, step):
        Y = y * sc
        d.line([(0, Y), (im.width, Y)], fill=(0, 255, 255), width=1)
        d.text((2, Y + 2), str(y0 + y), fill=(0, 255, 255))
    im.save(out)
    print(out, im.size, f"crop origin {x0},{y0} step {step} scale {sc}")


if __name__ == "__main__":
    main()
