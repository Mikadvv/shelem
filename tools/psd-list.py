from psd_tools import PSDImage
from PIL import Image

p = r"D:\shelem\استایل جدید\seprated items miz.psd"
psd = PSDImage.open(p)
print("psd", psd.size, "layers", len(list(psd.descendants())))


def walk(node, depth=0):
    for l in node:
        print("  " * depth + "- %s [%s] %s" % (l.name, l.kind,
              (l.bbox if hasattr(l, "bbox") else "")))
        if l.is_group():
            walk(l, depth + 1)


walk(psd)
