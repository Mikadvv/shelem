from PIL import Image
im = Image.open(r"D:\shelem\.psd-new\bid-clean2.png")
print("debug size", im.size)
# debug is 2x of head 1007x135 + body 999x655 (stacked at y=135? unknown) -> just crop cartouche & digits areas
# body2x local coords: cartouche box local x 403..612 y 246..341 ; digits x 321..437 y 128..178
for name, box in [("cart", (403-40, 246-30, 612+40, 341+30)), ("digits", (321-120, 128-20, 437+30, 178+20))]:
    b2 = tuple(v*2 for v in box)
    c = im.crop(b2)
    c = c.resize((c.width*2, c.height*2), Image.NEAREST)
    p = r"D:\shelem\.psd-new\zoom-%s.png" % name
    c.save(p)
    print(name, box, "->", p)
