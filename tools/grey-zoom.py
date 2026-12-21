from PIL import Image
im = Image.open(r"D:\shelem\docs\screens\reference\03-auction-150.png").convert("RGB")
c = im.crop((360, 1070, 500, 1120))
Z = 6
c = c.resize((c.width * Z, c.height * Z), Image.NEAREST)
c.save(r"D:\shelem\.psd-new\grey-digits.png")
print("wrote grey-digits.png", c.size, "source rect ref x360..500 y1070..1120 zoom %dx" % Z)
