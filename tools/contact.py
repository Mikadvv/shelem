# -*- coding: utf-8 -*-
import os, sys
from PIL import Image

d = r'D:\shelem\backend\cmd\play\web\assets\ui-h'
names = sys.argv[1:] or ['h-p1.png', 'h-p2.png', 'h-p3.png', 'h-p4.png']
ims = [Image.open(os.path.join(d, n)).convert('RGBA') for n in names]
W = max(i.width for i in ims)
H = sum(i.height + 10 for i in ims)
out = Image.new('RGBA', (W, H), (255, 0, 255, 255))
y = 0
for i in ims:
    out.alpha_composite(i, (0, y))
    y += i.height + 10
out.convert('RGB').save(r'D:\shelem\docs\screens\z-plaques.png')
for n, i in zip(names, ims):
    print(n, i.size)
print(out.size)