from PIL import Image, ImageDraw, ImageFont
import numpy as np

FONT = r"D:\shelem\backend\cmd\play\web\assets\fonts\Vazirmatn-Bold.ttf"
for fs in (200,):
    f = ImageFont.truetype(FONT, fs)
    img = Image.new("L", (fs * 4, fs * 3), 0)
    d = ImageDraw.Draw(img)
    d.text((fs, fs), "۳۲", font=f, fill=255)
    a = np.asarray(img)
    ys, xs = np.nonzero(a > 30)
    print("font", fs, "ink w/h:", xs.max() - xs.min() + 1, ys.max() - ys.min() + 1,
          "-> w/em", round((xs.max() - xs.min() + 1) / fs, 3), "h/em", round((ys.max() - ys.min() + 1) / fs, 3))
    print("  ascent/descent", f.getmetrics())
