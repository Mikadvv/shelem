"""Print a numbered contact sheet of a directory of PNGs.

    python tools/layer-sheet.py <dir> <out-prefix> [--tile 150] [--cols 6] [--per 30]
                                [--top N] [--min-area N] [--max-area N] [--sort area|name]

Tiles are laid out biggest-first on a dark checkerboard with the index, the file
name and the pixel size printed on each, so a sheet of two hundred layers can be
read at a glance instead of opened one at a time. Every page is written as
<out-prefix>-<n>.png; the tool prints what landed on each page.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

BG1, BG2 = (30, 34, 40), (18, 20, 24)


def main(argv):
    if len(argv) < 3:
        print(__doc__)
        return 2
    src, prefix = argv[1], argv[2]

    def opt(flag, cast, default):
        return cast(argv[argv.index(flag) + 1]) if flag in argv else default

    tile = opt("--tile", int, 150)
    cols = opt("--cols", int, 6)
    per = opt("--per", int, 30)
    top = opt("--top", int, 0)
    min_area = opt("--min-area", int, 0)
    max_area = opt("--max-area", int, 0)
    order = opt("--sort", str, "area")
    only = argv[argv.index("--only") + 1] if "--only" in argv else ""

    files = []
    for name in sorted(os.listdir(src)):
        if not name.lower().endswith(".png"):
            continue
        path = os.path.join(src, name)
        try:
            with Image.open(path) as im:
                size = im.size
        except Exception:
            continue
        area = size[0] * size[1]
        if area < min_area or (max_area and area > max_area):
            continue
        if only:
            # An explicit list wins over the size filters: when the question is
            # "what are these fourteen layers", the answer is not "the fourteen
            # biggest".
            try:
                index = int(name[1:4])
            except ValueError:
                continue
            if index not in [int(v) for v in only.split(",") if v.strip()]:
                continue
        files.append((name, area, size))
    if order == "area":
        files.sort(key=lambda f: -f[1])
    if top:
        files = files[:top]
    if not files:
        print("nothing matched")
        return 1

    label_h = 26
    rows = max(1, (per + cols - 1) // cols)
    cell_w, cell_h = tile, tile + label_h
    pages = (len(files) + per - 1) // per
    print("%d images -> %d page(s)" % (len(files), pages))

    for page in range(pages):
        chunk = files[page * per:(page + 1) * per]
        sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), BG1)
        draw = ImageDraw.Draw(sheet)
        for i in range(rows):
            for j in range(cols):
                if (i + j) % 2:
                    draw.rectangle([j * cell_w, i * cell_h, (j + 1) * cell_w, (i + 1) * cell_h],
                                   fill=BG2)
        listed = []
        for k, (name, area, size) in enumerate(chunk):
            r, c = divmod(k, cols)
            x, y = c * cell_w, r * cell_h
            with Image.open(os.path.join(src, name)) as im:
                im = im.convert("RGBA")
                scale = min((tile - 8) / float(max(1, im.width)), (tile - 8) / float(max(1, im.height)))
                if scale < 1:
                    im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))),
                                   Image.LANCZOS)
                px = x + (tile - im.width) // 2
                py = y + label_h + (tile - im.height) // 2
                sheet.paste(im, (px, py), im)
            draw.rectangle([x + 1, y + 1, x + tile - 2, y + tile + label_h - 2],
                           outline=(90, 80, 55))
            draw.text((x + 5, y + 4), "#%d  %dx%d" % (k, size[0], size[1]), fill=(240, 226, 180))
            draw.text((x + 5, y + label_h - 14), name[:24], fill=(150, 165, 150))
            listed.append("#%d %s %dx%d" % (k, name, size[0], size[1]))
        out = "%s-%d.png" % (prefix, page)
        sheet.save(out)
        print("%s : %s" % (out, ", ".join(listed)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
