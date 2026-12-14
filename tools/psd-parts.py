import sys, os
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from psd_tools import PSDImage

psd = PSDImage.open(r"D:\shelem\استایل جدید\frame.psd")
out = r"D:\shelem\.psd-new\parts"
os.makedirs(out, exist_ok=True)
for l in psd:
    if l.is_group():
        continue
    nm = str(l.name).replace(" ", "_").replace("(", "").replace(")", "")
    im = l.composite(viewport=l.bbox)
    p = os.path.join(out, f"{nm}.png")
    im.save(p)
    print(nm, l.bbox, l.visible, im.size)
