import sys, os
from PIL import Image
for p in sys.argv[1:]:
    im = Image.open(p)
    w, h = im.size
    im2 = im.resize((w // 4, h // 4), Image.LANCZOS)
    out = os.path.join(os.path.dirname(p), "small-" + os.path.basename(p))
    im2.save(out)
    print(out, im.size, "->", im2.size)
