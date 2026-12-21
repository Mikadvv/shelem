from PIL import Image

src = r"D:\shelem\.psd-new\lv-live.png"
im = Image.open(src)
print("shot", im.size)
S = 4
big = im.resize((im.size[0] * S, im.size[1] * S), Image.NEAREST)
big.save(r"D:\shelem\.psd-new\lv-live-4x.png")
print("zoom", big.size)
