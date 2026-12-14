from PIL import Image
import numpy as np

im = Image.open(r"D:\shelem\.psd-new\lv-live.png").convert("L")
a = np.asarray(im)
print("shot", im.size, "mean brightness", round(a.mean(), 1))
x0, x1, y0, y1 = 20, 100, 128, 176
sub = a[y0:y1, x0:x1]
chars = " .:-=+*#%@"
print("region x %d..%d y %d..%d  (max %d)" % (x0, x1, y0, y1, sub.max()))
for j in range(0, sub.shape[0], 1):
    row = "".join(chars[min(9, int(sub[j, i] / 25.6))] for i in range(sub.shape[1]))
    print("%4d %s" % (y0 + j, row))
