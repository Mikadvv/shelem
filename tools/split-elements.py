# -*- coding: utf-8 -*-
"""Cut UI elements off a studio sheet, one per file, with real alpha.

The owner's element sheets are laid out on a pale mottled grey. That grey is
the useful part: the elements are all saturated — engraved gold and emerald —
and the backdrop is not. So every pixel is classified by its own colour
saturation, the connected blobs are found, and each blob becomes its own PNG
with alpha. No hand-drawn boxes, no guessing coordinates, and elements that
merely sit near each other come out separate.

That matters beyond tidiness: an element in its own file is an element CSS can
animate. A corner bracket that is one file can breathe, and a banner that is
one file can shimmer, which a single flattened sheet cannot do.
"""
import argparse
import os
from collections import deque

from PIL import Image, ImageFilter

SRC = "D:\\shelem\\استایل جدید"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"

SHEETS = {
    "bars": "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png",
}


def load(sheet):
    return Image.open(os.path.join(SRC, SHEETS[sheet])).convert("RGB")


def mask_of(im, sat_min=26, val_min=26, feather=0.6):
    """A binary mask of everything that is NOT pale grey.

    HSV saturation is the discriminator rather than distance from a sampled
    colour: the backdrop is mottled enough that a distance threshold either
    leaks (and eats the element) or clips (and haloes it). Gold and emerald both
    have saturation well above 26; the grey sits below 12.
    """
    hsv = im.convert("HSV")
    h, s, v = hsv.split()
    sp, vp = s.load(), v.load()
    w, ht = im.size
    m = Image.new("L", (w, ht), 0)
    mp = m.load()
    for y in range(ht):
        for x in range(w):
            if sp[x, y] >= sat_min and vp[x, y] >= val_min:
                mp[x, y] = 255
    if feather:
        m = m.filter(ImageFilter.GaussianBlur(feather))
    return m


def blobs(mask, min_area):
    """Connected components, 8-connected, as bounding boxes."""
    w, h = mask.size
    mp = mask.load()
    seen = bytearray(w * h)
    out = []
    for y0 in range(h):
        for x0 in range(w):
            i0 = y0 * w + x0
            if seen[i0] or mp[x0, y0] < 128:
                continue
            q = deque([(x0, y0)])
            seen[i0] = 1
            n = 0
            lx, rx, ty, by = x0, x0, y0, y0
            while q:
                x, y = q.popleft()
                n += 1
                if x < lx: lx = x
                if x > rx: rx = x
                if y < ty: ty = y
                if y > by: by = y
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < w and 0 <= ny < h:
                            j = ny * w + nx
                            if not seen[j] and mp[nx, ny] >= 128:
                                seen[j] = 1
                                q.append((nx, ny))
            if n >= min_area:
                out.append((lx, ty, rx + 1, by + 1, n))
    return out


def clean(alpha, box, pad=3):
    """Drop specks that are not part of the element in this box.

    A blob's box can contain a stray fleck of the sheet's own noise. Keeping only
    the largest connected region inside the box removes it, at the cost of a
    second component pass over a small crop.
    """
    sub = alpha.crop(box)
    w, h = sub.size
    sp = sub.load()
    parts = blobs(sub, min_area=8)
    if len(parts) <= 1:
        return sub
    parts.sort(key=lambda p: -p[4])
    keep = Image.new("L", (w, h), 0)
    kp = keep.load()
    for x in range(w):
        for y in range(h):
            if sp[x, y] >= 128:
                kp[x, y] = sp[x, y]
    # zero everything outside the biggest part
    lx, ty, rx, by, _ = parts[0]
    for x in range(w):
        for y in range(h):
            if not (lx <= x < rx and ty <= y < by):
                kp[x, y] = 0
    return keep


def run(sheet, prefix, min_area=600, sat_min=26, pad=4, limit=40):
    im = load(sheet)
    alpha = mask_of(im, sat_min=sat_min)
    found = blobs(alpha, min_area)
    found.sort(key=lambda b: (b[1] // 40, b[0]))
    print("%s: %dx%d, %d blobs >= %d px" % (sheet, im.size[0], im.size[1],
                                            len(found), min_area))
    os.makedirs(OUT, exist_ok=True)
    made = []
    for i, (lx, ty, rx, by, n) in enumerate(found[:limit]):
        w, h = im.size
        box = (max(0, lx - pad), max(0, ty - pad), min(w, rx + pad), min(h, by + pad))
        piece = im.crop(box).convert("RGBA")
        a = clean(alpha, box)
        piece.putalpha(a)
        name = "%s-%02d.png" % (prefix, i)
        path = os.path.join(OUT, name)
        piece.save(path, optimize=True)
        made.append((name, piece.size, os.path.getsize(path) // 1024, n))
        print("  %-16s %4dx%-4d %4d KB  blob=%d" % (name, piece.size[0], piece.size[1],
                                                   os.path.getsize(path) // 1024, n))
    return made


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheet", default="bars", choices=sorted(SHEETS))
    ap.add_argument("--prefix", default="orn")
    ap.add_argument("--min-area", type=int, default=600)
    ap.add_argument("--sat", type=int, default=26)
    ap.add_argument("--limit", type=int, default=40)
    args = ap.parse_args()
    run(args.sheet, args.prefix, min_area=args.min_area, sat_min=args.sat, limit=args.limit)


if __name__ == "__main__":
    main()
