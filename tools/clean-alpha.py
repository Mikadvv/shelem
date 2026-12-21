"""Strip the colour that hides under fully transparent pixels of every web asset.

Why this exists
---------------
An RGBA pixel with alpha 0 has no visible colour, so most cuts never bother to clear
it.  But the colour is still in the file, and three ordinary things bring it back:

  * scaling the piece down (a 89x90 flourish drawn 45 px wide) resamples neighbouring
    pixels, mixing that hidden white into the art -- a white rim;
  * a filter or a mask can composite the premultiplied colour;
  * a piece drawn on a *light* ground shows it wherever the alpha creeps above zero.

That is the "white background under the icons and buttons" that shows up on the dark
green screens.  This walks every PNG under the play app's assets and sets r=g=b=0 on
every pixel whose alpha is 0.  Nothing with any alpha is touched: the art is untouched,
only the invisible ground it was cut from is removed.

Usage:  python tools/clean-alpha.py            (whole asset tree)
        python tools/clean-alpha.py <dir> [dir]  (one or more directories)

Prints ASCII only: this runs on a cp1252 console.
"""

import glob
import os
import sys

from PIL import Image

DEFAULT = r"D:\shelem\backend\cmd\play\web\assets"


def clean(path):
    """Return (changed, pixels_cleared).  Writes in place only when it must."""
    im = Image.open(path)
    if im.mode not in ("RGBA", "LA", "PA"):
        im = im.convert("RGBA")
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    cleared = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0 and (r or g or b):
                px[x, y] = (0, 0, 0, 0)
                cleared += 1
    if cleared:
        im.save(path, optimize=True)
    return cleared > 0, cleared


def main():
    roots = sys.argv[1:] or [DEFAULT]
    files = []
    for root in roots:
        files += glob.glob(os.path.join(root, "**", "*.png"), recursive=True)
    files = sorted(set(files))
    print("cleaning %d png files under %s" % (len(files), ", ".join(roots)))
    total_files = 0
    total_px = 0
    for f in files:
        changed, cleared = clean(f)
        if changed:
            total_files += 1
            total_px += cleared
            print("   %-40s cleared %7d hidden pixels"
                  % (os.path.relpath(f, roots[0]), cleared))
    print()
    print("%d files changed, %d hidden pixels cleared" % (total_files, total_px))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="ascii", errors="replace")
    main()
