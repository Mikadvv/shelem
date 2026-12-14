"""Cut the eight card backs with the rectangles the sheet actually has.

The sheet is 864x1152: two rows of four cards, a caption under each.  The cards
were measured off the illustration and are cut at one size, rounded, with a rim of
the sheet's own gold, so a back sits in the hand like a printed card.
"""
import os
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید\Gemini_Generated_Image_r7ahgrr7ahgrr7ah (1).jpeg"
OUT = r"D:\shelem\backend\cmd\play\web\assets\gem"
NAMES = [
    ("back-kashan",    (104, 132, 224, 314)),   # طرح فرش کاشان
    ("back-tazhib",    (280, 132, 400, 314)),   # طرح فیروزه و تذهیب
    ("back-saltanat",  (456, 132, 576, 314)),   # طرح طلایی سلطنتی
    ("back-bagh",      (632, 132, 752, 314)),   # طرح باغ ایرانی
    ("back-islami",    (104, 356, 224, 538)),   # طرح اسلامی سمرقندی
    ("back-khorshid",  (280, 356, 400, 538)),   # طرح خورشیدی ایرانی
    ("back-abbasi",    (456, 356, 576, 538)),   # طرح شاه عباسی
    ("back-joker",     (632, 356, 752, 538)),   # طرح جوکر رویال
]
CARD = (240, 348)


def main():
    im = Image.open(SRC).convert("RGB")
    os.makedirs(OUT, exist_ok=True)
    tw, th = CARD
    ss = 4
    mask = Image.new("L", (tw * ss, th * ss), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, tw * ss - 1, th * ss - 1), radius=int(tw * ss * .072), fill=255)
    mask = mask.resize(CARD, Image.LANCZOS)

    sheet = Image.new("RGB", (4 * (tw + 10), 2 * (th + 26)), (10, 44, 34))
    d = ImageDraw.Draw(sheet)
    for i, (name, box) in enumerate(NAMES):
        card = im.crop(box).resize(CARD, Image.LANCZOS)
        out = Image.new("RGB", CARD, (214, 176, 96))
        out.paste(card, (0, 0), mask)
        out.save(os.path.join(OUT, name + ".png"))
        x = (i % 4) * (tw + 10); y = (i // 4) * (th + 26)
        sheet.paste(out, (x + 5, y + 20))
        d.text((x + 8, y + 5), name, fill=(240, 225, 180))
    sheet.save(r"D:\shelem\docs\screens\cards-cut.png")
    print("cut", len(NAMES), "->", OUT)
    print("contact sheet: docs/screens/cards-cut.png", sheet.size)


if __name__ == "__main__":
    main()
