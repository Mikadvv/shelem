import os
from psd_tools import PSDImage

PSD = r"D:\shelem\استایل جدید\seprated items - Copy.psd"
psd = PSDImage.open(PSD)
print("canvas", psd.width, psd.height)


def walk(node, depth=0):
    for l in node:
        if l.is_group():
            print("  " * depth + f"[grp] {l.name} bbox={l.bbox}")
            walk(l, depth + 1)
        else:
            bb = l.bbox
            w = bb[2] - bb[0]
            h = bb[3] - bb[1]
            top = bb[1] < 190
            bot = bb[3] > 1180
            flag = ("TOP" if top else "   ") + ("BOT" if bot else "   ")
            print("  " * depth + f"{flag} {l.name!r:34s} bbox={bb} {w}x{h}")


walk(psd)
