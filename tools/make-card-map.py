# -*- coding: utf-8 -*-
"""Generate tools/card-crop-map.json for the new card sheets.

Layouts (verified visually via docs/screens/cards-inv-*.png and cards-row-*.jpg):

  gB   (Gemini_Generated_Image (1).png)   13 cols x 4 rows + 5 extras
       row0 hearts A K Q J 10 9 8 7 6 5 4 3 2
       row1 diamonds  (same rank order)
       row2 clubs     (same rank order)
       row3 spades    (same rank order)
       row4 (cols 4..12) joker-red, joker-black, spade-A (2nd art), back-red, back-blue

  gA   (Gemini_Generated_Image.png)       7 cols x 4 rows
       row0 hearts 8 7 6 5 4 3 2 ; row1 diamonds ; row2 clubs ; row3 spades

  gg6d (Gemini_Generated_Image_gg6drpgg6drpgg6d.png)   6 cols x 5 rows
       row0 hearts A K Q J 10 9 ; row1 diamonds ; row2 clubs ; row3 spades
       row4 (cols 1..5) joker-red, joker-black, spade-A (ornate 3rd art), back-red, back-blue

Every box is grown by MARGIN px. Anti-aliased/dark outlines can have alpha < 60 and
would be clipped by the alpha>A_EDGE inventory mask, so the box is then re-grown to
the last pixel with alpha >= max(A_REL * local max alpha, A_MIN) on each side (this
recovers the dark picture-frame of the ornate spade-A).

Usage: python tools/card-rows.py  ->  python tools/make-card-map.py
"""
import json, os
import numpy as np
from PIL import Image

SRC = r"D:\shelem\استایل جدید"
OUTMAP = r"D:\shelem\tools\card-crop-map.json"
SCREENS = r"D:\shelem\docs\screens"

SHEETS = {
    "gB":   "Gemini_Generated_Image (1).png",
    "gA":   "Gemini_Generated_Image.png",
    "gg6d": "Gemini_Generated_Image_gg6drpgg6drpgg6d.png",
}

RANKS = ["a", "k", "q", "j", "10", "9", "8", "7", "6", "5", "4", "3", "2"]
TAIL = ["10", "9", "8", "7", "6", "5", "4", "3", "2"]

MARGIN = 1       # 1px of art margin: the alpha falloff is only ~2px wide, so nothing clips
A_EDGE = 60      # same alpha threshold as tools/inventory.py
A_REL = 0.30     # grow to alpha >= 30% of the neighbour blobs' max alpha
A_MIN = 24


def names_for(key):
    """Sheet key -> {row: {col: name}}, using the verified layouts above."""
    if key == "gB":
        plan = {}
        for r, suit in enumerate(["heart", "diamond", "club", "spade"]):
            plan[r] = {c: "%s-%s" % (suit, RANKS[c]) for c in range(13)}
        plan[4] = {4: "joker-red", 5: "joker-black", 6: "spade-a-alt",
                   7: "back-red", 8: "back-blue"}
        return plan
    if key == "gA":
        plan = {}
        for r, suit in enumerate(["heart", "diamond", "club", "spade"]):
            plan[r] = {c: "%s-%s" % (suit, TAIL[c]) for c in range(7)}
        return plan
    # gg6d
    plan = {}
    for r, suit in enumerate(["heart", "diamond", "club", "spade"]):
        plan[r] = {c: "%s-%s" % (suit, RANKS[c]) for c in range(6)}
    plan[4] = {1: "joker-red", 2: "joker-black",
               3: None,        # 3rd A-spade: pixel-identical art to gB's, see DROP below
               4: "back-red", 5: "back-blue"}
    return plan


MAXGROW = 4      # cards sit ~7 px apart; never grow far enough to reach a neighbour


def grow_alpha(a, x0, y0, x1, y1, ref_alpha):
    """Extend a box to the last column/row with alpha >= max(A_REL*ref, A_MIN)."""
    thr = max(A_MIN, A_REL * ref_alpha)
    h, w = a.shape
    g = 0
    while g < MAXGROW and x0 > 0 and (a[y0:y1 + 1, x0 - 1] >= thr).any():
        x0 -= 1; g += 1
    g = 0
    while g < MAXGROW and x1 + 1 < w and (a[y0:y1 + 1, x1 + 1] >= thr).any():
        x1 += 1; g += 1
    g = 0
    while g < MAXGROW and y0 > 0 and (a[y0 - 1, x0:x1 + 1] >= thr).any():
        y0 -= 1; g += 1
    g = 0
    while g < MAXGROW and y1 + 1 < h and (a[y1 + 1, x0:x1 + 1] >= thr).any():
        y1 += 1; g += 1
    return x0, y0, x1, y1


def main():
    todo, notes = [], []
    for key in ("gB", "gg6d"):          # gB = full deck; gg6d = jokers/backs/ornate A
        path = os.path.join(SRC, SHEETS[key])
        im = Image.open(path).convert("RGBA")
        alpha = np.asarray(im, dtype=np.uint8)[:, :, 3]
        boxes = json.load(open(os.path.join(SCREENS, "cards-inv-%s.json" % key), encoding="utf-8"))
        # group into rows by y0 proximity, then sort left->right (same as card-rows.py)
        boxes = sorted(boxes, key=lambda b: (b[1], b[0]))
        rows, cur = [], [boxes[0]]
        for b in boxes[1:]:
            if abs(b[1] - cur[0][1]) <= 20:
                cur.append(b)
            else:
                rows.append(sorted(cur, key=lambda z: z[0])); cur = [b]
        rows.append(sorted(cur, key=lambda z: z[0]))

        plan = names_for(key)
        if len(rows) != len(plan):
            raise SystemExit("%s: %d rows detected, %d planned" % (key, len(rows), len(plan)))
        for ri, row in enumerate(rows):
            # plan[ri] is keyed by the sheet's true column index; a row's detected
            # blobs are numbered 0..n-1, so map them through the plan's sorted keys.
            cols = sorted(plan[ri].keys())
            if len(row) != len(cols):
                raise SystemExit("%s row %d: %d blobs, %d planned" % (key, ri, len(row), len(cols)))
            for ci, b in enumerate(row):
                name = plan[ri][cols[ci]]
                if name is None:
                    notes.append("DROP [%s r%d c%d] %s: same art as an earlier cut" % (
                        key, ri, ci, (b[0], b[1], b[2], b[3])))
                    continue
                x0, y0, x1, y1 = b[0] - MARGIN, b[1] - MARGIN, b[2] + MARGIN, b[3] + MARGIN
                x0 = max(0, x0); y0 = max(0, y0)
                x1 = min(im.width - 1, x1); y1 = min(im.height - 1, y1)
                # reference alpha: robust peak inside the box
                ref = float(np.percentile(alpha[y0:y1 + 1, x0:x1 + 1], 99.5))
                gx0, gy0, gx1, gy1 = grow_alpha(alpha, x0, y0, x1, y1, ref)
                if (gx0, gy0, gx1, gy1) != (x0, y0, x1, y1):
                    notes.append("%s [%s r%d c%d]: box grown %s -> %s" % (
                        name, key, ri, ci, (x0, y0, x1, y1), (gx0, gy0, gx1, gy1)))
                    x0, y0, x1, y1 = gx0, gy0, gx1, gy1
                todo.append([name, key, x0, y0, x1, y1])

    json.dump(todo, open(OUTMAP, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print("names: %d  (unique: %d)" % (len(todo), len(set(t[0] for t in todo))))
    seen, dups = set(), []
    for t in todo:
        if t[0] in seen:
            dups.append(t)
        seen.add(t[0])
    for t in dups:
        print("  SKIP duplicate name %-14s %s %d,%d-%d,%d" % (t[0], t[1], t[2], t[3], t[4], t[5]))
    for n in notes:
        print("  " + n)
    if not notes:
        print("  (no box had to be grown)")


if __name__ == "__main__":
    main()
