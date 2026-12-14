"""Find the pieces on the owner's element sheet: a transparent plate in, boxes out.

Gemini_Generated_Image_uhga5luhga5luhga.png looks like elements on white, but the
plate is transparent and the white was only the viewer's composite: the RGB under
a zero-alpha pixel is dark brown.  So the cut is already done by the artist of the
sheet - this script only measures where each piece is, by labelling the connected
components of the alpha channel.

Prints ASCII only: this runs on a cp1252 console and Persian in a print() crashes.
"""

import sys
from collections import deque

from PIL import Image

SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image_uhga5luhga5luhga.png"


def components(alpha, w, h, floor=10):
    seen = bytearray(w * h)
    out = []
    for start in range(w * h):
        if seen[start] or alpha[start] <= floor:
            continue
        seen[start] = 1
        q = deque([start])
        x0 = x1 = start % w
        y0 = y1 = start // w
        area = 0
        while q:
            i = q.popleft()
            area += 1
            x = i % w
            y = i // w
            if x < x0:
                x0 = x
            if x > x1:
                x1 = x
            if y < y0:
                y0 = y
            if y > y1:
                y1 = y
            for dy in (-1, 0, 1):
                ny = y + dy
                if ny < 0 or ny >= h:
                    continue
                j0 = ny * w
                for dx in (-1, 0, 1):
                    nx = x + dx
                    if nx < 0 or nx >= w:
                        continue
                    j = j0 + nx
                    if seen[j] or alpha[j] <= floor:
                        continue
                    seen[j] = 1
                    q.append(j)
        out.append((x0, y0, x1 - x0 + 1, y1 - y0 + 1, area))
    return out


def main():
    im = Image.open(SHEET)
    print("mode", im.mode, "size", im.size)
    rgba = im.convert("RGBA")
    w, h = rgba.size
    alpha = bytes(rgba.getchannel("A").tobytes())
    print("alpha min/max", min(alpha), max(alpha),
          "opaque%", round(100.0 * sum(1 for a in alpha if a > 200) / (w * h), 1))
    boxes = [b for b in components(alpha, w, h) if b[4] >= 250]
    boxes.sort(key=lambda b: (round(b[1] / 30.0), b[0]))
    print("sheet %dx%d, %d pieces" % (w, h, len(boxes)))
    print(" idx    x    y    w    h   area  fill%")
    for i, (x, y, bw, bh, area) in enumerate(boxes):
        fill = 100.0 * area / (bw * bh)
        print("%3d %5d %5d %5d %5d %7d %5.1f" % (i, x, y, bw, bh, area, fill))


if __name__ == "__main__":
    sys.exit(main())