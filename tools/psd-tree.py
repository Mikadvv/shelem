"""Print the profile sheet's layer tree through psd_tools (names, boxes, visibility).

    python tools/psd-tree.py [substring]
"""
import sys
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\پروفایل.psd"
want = sys.argv[1].lower() if len(sys.argv) > 1 else ""

psd = PSDImage.open(PSD)
print("canvas", psd.width, "x", psd.height)


def walk(node, depth=0):
    for layer in node:
        name = layer.name or ""
        b = layer.bbox
        w, h = b[2] - b[0], b[3] - b[1]
        kind = "group" if layer.is_group() else ("vis" if layer.visible else "hid")
        if not want or want in name.lower():
            print(f"{'  ' * depth}{name[:56]:56s} {kind:5s} {w:4d}x{h:<4d} at {b[0]},{b[1]}")
        if layer.is_group():
            walk(layer, depth + 1)


walk(psd)