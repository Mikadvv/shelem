import sys, os
from PIL import Image
for p in sys.argv[1:]:
    im = Image.open(p)
    w, h = im.size
    f = max(1, round(w / 430))
    im2 = im.resize((w // f, h // f), Image.LANCZOS)
    out = os.path.join(os.path.dirname(p), "v-" + os.path.basename(p))
    im2.save(out)
    print(out, im.size, "->", im2.size)
