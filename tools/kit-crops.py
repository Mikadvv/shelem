import os
from PIL import Image

SRC = os.path.join("D:\\shelem", "\u0627\u0633\u062a\u0627\u06cc\u0644 \u062c\u062f\u06cc\u062f")
OUT = "D:\\shelem\\.psd-new"

def crop(src, box, out, scale=2.0):
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    x0, y0, x1, y1 = box
    c = im.crop((x0, y0, x1, y1))
    w = int(c.width * scale); h = int(c.height * scale)
    c = c.resize((w, h), Image.LANCZOS)
    p = os.path.join(OUT, out)
    c.save(p)
    print(out, c.width, c.height)

# kit sheet with buttons / labels
crop("Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png", (0, 540, 864, 860), "kit2-a.png", 1.7)
crop("Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png", (0, 850, 864, 1152), "kit2-b.png", 1.7)
crop("Gemini_Generated_Image_h6r5tah6r5tah6r5.png", (0, 0, 864, 400), "kit3-a.png", 1.7)
crop("Gemini_Generated_Image_h6r5tah6r5tah6r5.png", (0, 380, 864, 780), "kit3-b.png", 1.7)
crop("Gemini_Generated_Image_h6r5tah6r5tah6r5.png", (0, 760, 864, 1152), "kit3-c.png", 1.7)
