"""Cut the eight card backs, two ways: by measuring the sheet, and by eye.

The sheet is a flat illustration, so the cards are found by their gold frames: a
pixel is a frame pixel when it is bright and yellow.  Run-lengths of that mask
give the frames exactly, without guessing where an illustration put them.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید\Gemini_Generated_Image_r7ahgrr7ahgrr7ah (1).jpeg"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"
NAMES = ["back-kashan", "back-tazhib", "back-saltanat", "back-bagh",
         "back-islami", "back-khorshid", "back-abbasi", "back-joker"]
CARD = (240, 348)


def runs(flat, min_len):
    """Groups of consecutive True in a 1-D boolean array, as (start, stop) pairs."""
    out, start = [], None
    for i, v in enumerate(flat):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    if start is not None and len(flat) - start >= min_len:
        out.append((start, len(flat)))
    return out


def frames(a):
    r = a[:, :, 0].astype(int); g = a[:, :, 1].astype(int); b = a[:, :, 2].astype(int)
    gold = (r > 150) & (g > 110) & (b < 170) & (r - b > 40) & (g - b > 20)
    # columns that hold a long vertical gold edge = the cards' sides
    tall = gold.sum(axis=0) > 120
    wide = gold.sum(axis=1) > 120
    return runs(tall, 1), runs(wide, 1)


def main():
    im = Image.open(SRC).convert("RGB")
    a = np.asarray(im)
    cs, rs = frames(a)
    print("gold columns:", cs[:24])
    print("gold rows:   ", rs[:24])


if __name__ == "__main__":
    main()
