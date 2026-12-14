"""List a PSD's layers with their exact rectangles, via Pillow.

The owner's sheets are layered, and a layer's stored rectangle is where its art
actually sits — far more reliable than detecting a ring in a flattened image.

Usage: python tools/psd-rects.py <in.psd> [name-filter]
"""
import sys

from PIL import Image


def main(path, pat=""):
    ps = Image.open(path)
    W, H = ps.size
    print(f"canvas {W}x{H}  frames {ps.n_frames}")
    pat = pat.lower()
    for i in range(ps.n_frames):
        try:
            ps.seek(i)
        except EOFError:
            break
        info = ps.info
        name = (info.get("name") or info.get("layer") or "?")
        box = info.get("bbox") or info.get("offset")
        if pat and pat not in str(name).lower():
            continue
        x, y = (box[0], box[1]) if box else (None, None)
        bw, bh = (box[2] - box[0], box[3] - box[1]) if box else (None, None)
        centre = f"c=({(box[0] + box[2]) / 2:7.1f},{(box[1] + box[3]) / 2:7.1f})" if box else ""
        frac = (f"cx/W={(box[0] + box[2]) / 2 / W:.4f} cy/H={(box[1] + box[3]) / 2 / H:.4f} "
                f"w/W={bw / W:.4f} h/H={bh / H:.4f}") if box else ""
        print(f"  [{i:3d}] {str(name)[:30]:30s} bbox={str(box):26s} {bw}x{bh} {centre} {frac}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "")
