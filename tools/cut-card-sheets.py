# -*- coding: utf-8 -*-
"""Cut playing-card art from the NEW Gemini card sheets.

Source is the full-deck sheet `Gemini_Generated_Image (1).png`: its 52 cards, the two
jokers, both card backs and its second A-spade cut are the same base art as the other
two new sheets, and it is the highest-resolution rendering of it (the 1344x756 twin
`Gemini_Generated_Image.png` is a Lanczos resample of it -- round-trip diff 5.2 vs
15.8 for a straight upscale -- and the 1152x864 sheet is a coarser rendition), so all
57 cuts come from one source and share one geometry.

Stage 1 (`inv`)   : vectorised alpha-blob inventory of a sheet, prints boxes, writes
                    numbered overlay + JSON so crops can be hand-verified.
Stage 2 (`cut`)   : crop every card named in tools/card-crop-map.json, feather the
                    outer 2px ring (same recipe as tools/cut-ui-kit.py) and write
                    backend/cmd/play/web/assets/cards/<name>.png
Stage 3 (`verify`): label-ABOVE-image contact sheet docs/screens/cards-cut.png
                    plus docs/screens/cards-cut-report.json

Companion tools: tools/make-card-map.py (build the crop map from the inventory),
tools/card-rows.py (per-row identity strips), tools/card-sheets-montage.py (one
image of all three sheets), tools/zoom.py (fine-ruler zoom of one region).

Usage:
  python tools/cut-card-sheets.py inv
  python tools/cut-card-sheets.py cut
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\backend\cmd\play\web\assets\cards"
SCREENS = r"D:\shelem\docs\screens"
MAP = r"D:\shelem\tools\card-crop-map.json"

# sheet key -> filename (the two 1344x756 sheets differ only by a space + "(1)")
SHEETS = {
    "gg6d": "Gemini_Generated_Image_gg6drpgg6drpgg6d.png",
    "gA":   "Gemini_Generated_Image.png",
    "gB":   "Gemini_Generated_Image (1).png",
}

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inventory import UF, components, merge, classify, load  # noqa: E402


def run_inv(key, min_area=400, gap=2):
    im, arr, mask = load(SHEETS[key])
    raw = components(mask, min_area)
    boxes = merge(raw, gap)
    boxes.sort(key=lambda b: (b[1] // 40, b[0]))
    print("=== %s %dx%d blobs=%d (raw %d)" % (key, im.width, im.height, len(boxes), len(raw)))
    for i, b in enumerate(boxes, 1):
        print("%3d x %4d-%4d y %4d-%4d %s" % (i, b[0], b[2], b[1], b[3], json.dumps(classify(arr, b))))
    vis = im.convert("RGB").copy()
    d = ImageDraw.Draw(vis)
    for i, b in enumerate(boxes, 1):
        d.rectangle([b[0], b[1], b[2], b[3]], outline=(255, 255, 0), width=1)
        d.text((b[0] + 2, b[1] + 1), str(i), fill=(255, 80, 80))
    vis.save(os.path.join(SCREENS, "cards-inv-%s.png" % key))
    json.dump([[int(v) for v in b[:5]] for b in boxes],
              open(os.path.join(SCREENS, "cards-inv-%s.json" % key), "w", encoding="utf-8"), indent=1)
    json.dump([[int(v) for v in b[:5]] for b in raw],
              open(os.path.join(SCREENS, "cards-raw-%s.json" % key), "w", encoding="utf-8"), indent=1)
    print("saved %s  (merged %d -> %d)" % (os.path.join(SCREENS, "cards-inv-%s.png" % key), len(raw), len(boxes)))
    return boxes


def feather(im, px=2):
    arr = np.asarray(im, dtype=np.float32).copy()
    h, w = arr.shape[:2]
    px = min(px, max(1, (min(h, w) - 2) // 2))
    ramp = np.ones((h, w), dtype=np.float32)
    for i in range(px):
        v = (i + 1) / (px + 1.0)
        ramp[i, :] = np.minimum(ramp[i, :], v)
        ramp[h - 1 - i, :] = np.minimum(ramp[h - 1 - i, :], v)
        ramp[:, i] = np.minimum(ramp[:, i], v)
        ramp[:, w - 1 - i] = np.minimum(ramp[:, w - 1 - i], v)
    arr[:, :, 3] *= ramp
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def run_cut():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(SCREENS, exist_ok=True)
    raw = json.load(open(MAP, encoding="utf-8"))
    # one file per name: the FIRST occurrence in card-crop-map.json wins
    # (the map is ordered best-source-first, so lower-resolution twins are skipped)
    todo, seen = [], set()
    for e in raw:
        if e[0] in seen:
            print("skip duplicate name %-14s %s" % (e[0], e[1]))
            continue
        seen.add(e[0])
        todo.append(e)
    cache, made, report = {}, [], []
    for e in todo:
        name, key, x0, y0, x1, y1 = e[0], e[1], int(e[2]), int(e[3]), int(e[4]), int(e[5])
        if key not in cache:
            cache[key] = Image.open(os.path.join(SRC, SHEETS[key])).convert("RGBA")
        im = cache[key]
        x0 = max(0, min(x0, im.width - 2)); x1 = max(x0 + 1, min(x1, im.width - 1))
        y0 = max(0, min(y0, im.height - 2)); y1 = max(y0 + 1, min(y1, im.height - 1))
        piece = feather(im.crop((x0, y0, x1 + 1, y1 + 1)))
        piece.save(os.path.join(OUT, name + ".png"))
        made.append((name, piece, key))
        report.append({"name": name, "sheet": SHEETS[key], "x0": x0, "y0": y0,
                       "x1": x1, "y1": y1, "w": piece.width, "h": piece.height})

    json.dump(report, open(os.path.join(SCREENS, "cards-cut-report.json"), "w", encoding="utf-8"),
              indent=1, ensure_ascii=False)

    # label-ABOVE-image contact sheet: name bar sits directly on top of its art
    # 4 cols x 245px = 980px wide, tile art ~210px, so the whole sheet is readable
    cols, cw, art_h, bar_h = 4, 245, 215, 16
    ch = art_h + bar_h
    rows = (len(made) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * ch), (7, 32, 26))
    d = ImageDraw.Draw(sheet)
    for i, (name, im, key) in enumerate(made):
        cx0, cy0 = (i % cols) * cw, (i // cols) * ch
        d.rectangle([cx0, cy0, cx0 + cw - 1, cy0 + bar_h - 1], fill=(18, 52, 42))
        d.text((cx0 + 3, cy0 + 4), "%s   %dx%d  [%s]" % (name, im.width, im.height, key),
               fill=(255, 232, 170))
        k = min((cw - 10) / im.width, (art_h - 6) / im.height)
        t = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
        bg = Image.new("RGB", t.size, (12, 20, 28))          # dark bg so alpha reads
        bg.paste(t, (0, 0), t)
        sheet.paste(bg, (cx0 + (cw - t.width) // 2, cy0 + bar_h + 3))
        d.rectangle([cx0, cy0, cx0 + cw - 1, cy0 + ch - 1], outline=(30, 78, 64))
    path = os.path.join(SCREENS, "cards-cut.png")
    sheet.save(path)
    print("pieces: %d  contact: %s %s" % (len(made), path, sheet.size))
    # readable bands (< 1MB, <= 1200px per side) for visual verification
    for bi, y0 in enumerate(range(0, sheet.height, 1200)):
        band = sheet.crop((0, y0, sheet.width, min(sheet.height, y0 + 1200)))
        bp = os.path.join(SCREENS, "cards-cut-band%d.jpg" % bi)
        band.save(bp, quality=82, optimize=True)
        print("  band %d: %s %s" % (bi, bp, band.size))
    for r in report:
        print("%-16s %-4s %5d,%5d - %5d,%5d  %dx%d" % tuple(
            [r["name"], r["sheet"][-12:]] + [r[k] for k in ("x0", "y0", "x1", "y1", "w", "h")]))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "inv"
    if cmd == "inv":
        for k in (sys.argv[2:] or list(SHEETS)):
            run_inv(k)
    elif cmd == "cut":
        run_cut()
