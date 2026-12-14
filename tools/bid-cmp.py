# -*- coding: utf-8 -*-
"""Side-by-side of the ORIGINAL grey-line strip and the CLEANED one."""
import numpy as np
from PIL import Image

REF = "D:\\shelem\\docs\\screens\\reference\\03-auction-150.png"
DST = "D:\\shelem\\backend\\cmd\\play\\web\\assets\\ui-t\\"
OUT = "D:\\shelem\\.psd-new\\"
BX0, BY0 = 41, 946
src = np.asarray(Image.open(REF).convert("RGB")).astype(np.uint8)
body = np.asarray(Image.open(DST + "bid-body.png").convert("RGB")).astype(np.uint8)

x0, x1 = 41 + 280, 41 + 560      # ref x 321..601
y0, y1 = 946 + 110, 946 + 200    # local y 110..200  -> ref 1056..1146
orig = src[y0:y1, x0:x1]
clean = body[110:200, 280:560]
strip = np.concatenate([orig, np.full((orig.shape[0], 8, 3), 255, np.uint8), clean], axis=1)
Image.fromarray(strip).resize((strip.shape[1] * 3, strip.shape[0] * 3), Image.NEAREST) \
    .save(OUT + "cmp-last.png")
print("orig left / cleaned right ->", strip.shape)
