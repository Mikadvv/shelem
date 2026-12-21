# -*- coding: utf-8 -*-
"""Cut UI pieces from the reference sheets using explicit rectangles.

`tools/ui-crop-map.json` holds [name, sheet, x0, y0, x1, y1] with coordinates read
from the sheet inventory. Each piece is cropped from the sheet's RGBA art, its
outer 2px ring is feathered, and it is written to
`backend/cmd/play/web/assets/ui/<name>.png`.

A labelled contact sheet is written to `docs/screens/ui-kit-cut.png` so the cuts
can be verified visually before they are wired into the app.
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui"
SCREENS = r"D:\shelem\docs\screens"
MAP = r"D:\shelem\tools\ui-crop-map.json"

SHEETS = {
    "hero": "Gemini_Generated_Image_h6r5tah6r5tah6r5.png",
    "kit1": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (1).png",
    "kit2": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png",
    "card": "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png",
    "mdln": "Gemini_Generated_Image_wazzlvwazzlvwazz.png",
}


def feather(im, px=2):
    arr = np.asarray(im, dtype=np.float32).copy()
    h, w = arr.shape[:2]
    px = min(px, max(1, (min(h, w) - 2) // 2))
    ramp = np.ones((h, w), dtype=np.float32)
    for i in range(px):
        v = (i + 1) / (px + 1.0)
        ramp[i, :] = np.minimum(ramp[i, :], v)
        ramp[h - 1 - i, :] = np.minimum(ramp[h - 1 - i, :], v)
        ramp[:, i] = np.minimum(ramp[:, i], v)
        ramp[:, w - 1 - i] = np.minimum(ramp[:, w - 1 - i], v)
    arr[:, :, 3] *= ramp
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def main():
    os.makedirs(OUT, exist_ok=True)
    todo = json.load(open(MAP, encoding="utf-8"))
    cache, made = {}, []
    for name, key, x0, y0, x1, y1 in todo:
        if key not in cache:
            cache[key] = Image.open(os.path.join(SRC, SHEETS[key])).convert("RGBA")
        im = cache[key]
        x0 = max(0, min(x0, im.width - 2)); x1 = max(x0 + 1, min(x1, im.width - 1))
        y0 = max(0, min(y0, im.height - 2)); y1 = max(y0 + 1, min(y1, im.height - 1))
        piece = feather(im.crop((x0, y0, x1 + 1, y1 + 1)))
        piece.save(os.path.join(OUT, name + ".png"))
        made.append((name, piece))

    cols, cw, ch = 6, 180, 250
    rows = (len(made) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * ch), (7, 32, 26))
    d = ImageDraw.Draw(sheet)
    for i, (name, im) in enumerate(made):
        cx0, cy0 = (i % cols) * cw, (i // cols) * ch
        k = min((cw - 12) / im.width, (ch - 34) / im.height)
        t = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
        sheet.paste(t, (cx0 + (cw - t.width) // 2, cy0 + 4), t)
        d.text((cx0 + 4, cy0 + ch - 14), name[:24], fill=(240, 220, 160))
        d.rectangle([cx0, cy0, cx0 + cw - 1, cy0 + ch - 1], outline=(20, 60, 50))
    path = os.path.join(SCREENS, "ui-kit-cut.png")
    sheet.save(path)
    print("pieces: %d  contact: %s %s" % (len(made), path, sheet.size))


if __name__ == "__main__":
    main()
