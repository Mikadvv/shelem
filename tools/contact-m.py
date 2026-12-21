# -*- coding: utf-8 -*-
"""Contact sheet of the ui-m cuts on magenta, to prove no cut is clipped."""
import os
import numpy as np
from PIL import Image

D = r'D:\shelem\backend\cmd\play\web\assets\ui-m'
OUT = r'D:\shelem\docs\screens\z-m.png'
names = ['m-badge.png', 'm-header.png', 'm-ring.png', 'm-invite.png',
         'm-chatbar.png', 'm-leave.png', 'm-send.png', 'm-back.png']
ims = [Image.open(os.path.join(D, n)).convert('RGBA') for n in names]
W = max(i.width for i in ims) + 20
H = sum(i.height + 14 for i in ims) + 20
sheet = Image.new('RGBA', (W, H), (255, 0, 255, 255))
y = 10
for i in ims:
    sheet.alpha_composite(i, (10, y))
    y += i.height + 14
sheet.convert('RGB').save(OUT)
print(OUT, sheet.size)