# -*- coding: utf-8 -*-
"""Cut the reference UI kit from the supplied sheets (authoritative version).

Every piece is declared as a generous rectangle measured from the numbered blob
inventory (`tools/inventory.py`) and zoomed rulers (`tools/zoom.py`). By default
the crop is then TIGHTENED to the connected piece of artwork nearest the
midpoint of that rectangle (alpha > 60 is the sheet's true mask), so a slightly
off measurement cannot clip or pad the art. Pieces that are deliberately a
composite of several detached parts use mode "r" (use the rectangle as measured)
or mode "u" (tighten to the UNION bbox of every blob inside the rect).

Output: backend/cmd/play/web/assets/ui/<name>.png  (outer 2px of alpha feathered)
Verify with: python tools/ui-verify.py
"""
import os, sys
import numpy as np
from PIL import Image

SRC = r"D:\shelem\استایل جدید"
OUT = r"D:\shelem\backend\cmd\play\web\assets\ui"

SHEETS = {
    "hero": "Gemini_Generated_Image_h6r5tah6r5tah6r5.png",
    "kit1": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (1).png",
    "kit2": "Gemini_Generated_Image_h6r5tah6r5tah6r5 (2).png",
    "card": "Gemini_Generated_Image_eqvzjveqvzjveqvz (1).png",
    "mdln": "Gemini_Generated_Image_wazzlvwazzlvwazz.png",
}

# name, sheet, x0, y0, x1, y1 [, mode: "c" tighten to nearest component (default), "r" keep rect]
PIECES = [
    # ---------------- hero: brand, bars, icons ----------------
    ("logo-lockup", "hero", 30, 34, 300, 245, "r"),
    ("bar-gold", "hero", 330, 28, 540, 98),
    ("bar-usdt", "hero", 556, 28, 765, 98),
    ("icon-gear", "hero", 778, 34, 836, 92),
    ("icon-sound", "hero", 782, 114, 832, 158, "u"),
    ("icon-video", "hero", 778, 179, 834, 229),
    ("icon-cam-off", "hero", 783, 243, 832, 299),
    ("icon-bell", "hero", 783, 313, 832, 369),
    ("avatar-hex", "hero", 325, 110, 630, 375, "r"),
    ("avatar-round", "hero", 630, 117, 775, 290, "r"),
    ("plaque-real", "hero", 53, 258, 282, 366),
    ("toggle-cam", "hero", 641, 311, 766, 369),
    # ---------------- hero: cards ----------------
    ("fan-royal", "hero", 30, 391, 398, 578, "r"),
    ("card-joker", "hero", 395, 400, 516, 567, "r"),
    ("pip-spade", "hero", 532, 398, 604, 480),
    ("pip-heart", "hero", 602, 402, 678, 477),
    ("pip-diamond", "hero", 533, 480, 603, 563),
    ("pip-club", "hero", 602, 481, 679, 563),
    ("stack-backs", "hero", 679, 405, 836, 559, "r"),
    # ---------------- hero: plates & buttons ----------------
    ("plate-online", "hero", 25, 578, 310, 675),
    ("plate-league", "hero", 322, 588, 567, 667),
    ("plate-gem", "hero", 581, 584, 834, 670),
    ("plate-private", "hero", 27, 676, 308, 754),
    ("btn-cancel", "hero", 322, 676, 567, 754),
    ("plaque-wood", "hero", 581, 674, 834, 754),
    ("plate-hokm", "hero", 32, 760, 303, 838),
    ("toggle-joker", "hero", 320, 768, 569, 829),
    ("btn-google", "hero", 583, 767, 833, 831),
    # ---------------- hero: lobby icon tiles ----------------
    ("icon-wheel", "hero", 34, 856, 152, 985, "r"),
    ("icon-gift", "hero", 172, 858, 293, 984, "r"),
    ("icon-market", "hero", 305, 858, 439, 984, "r"),
    ("icon-invite", "hero", 27, 997, 159, 1124, "r"),
    ("icon-chat", "hero", 172, 997, 293, 1124, "r"),
    ("icon-trophy", "hero", 312, 997, 433, 1123, "r"),
    # ---------------- hero: ornaments ----------------
    ("corner-lotus", "hero", 462, 862, 553, 956, "r"),
    ("corner-lotus-tr", "hero", 737, 862, 828, 956, "r"),
    ("bar-green-sm", "hero", 574, 857, 750, 892, "r"),
    ("rule-arrow", "hero", 546, 912, 748, 952),
    ("rule-flower", "hero", 585, 958, 816, 1000, "u"),
    ("rule-scroll", "hero", 572, 1018, 830, 1058, "u"),
    ("ribbon-sm", "hero", 564, 1056, 836, 1141, "r"),
    ("corner-lotus-bl", "hero", 462, 1022, 553, 1117, "r"),
    # ---------------- kit1: card backs, tray, big frame, panels ----------------
    ("cardback-blue", "kit1", 30, 30, 158, 217),
    ("cardback-red", "kit1", 163, 30, 291, 217),
    ("cardback-green", "kit1", 296, 30, 423, 217),
    ("stack-backs-b", "kit1", 433, 36, 650, 215, "r"),
    ("card-tray", "kit1", 658, 38, 834, 217),
    ("frame-title", "kit1", 260, 238, 603, 357, "r"),
    ("plate-pro", "kit1", 91, 338, 303, 420, "r"),
    ("plate-select", "kit1", 326, 365, 537, 427, "r"),
    ("plate-cup", "kit1", 561, 339, 772, 420, "r"),
    ("corner-blue-tl", "kit1", 35, 245, 176, 386, "r"),
    ("corner-blue-tr", "kit1", 688, 245, 828, 386, "r"),
    ("corner-blue-bl", "kit1", 35, 428, 175, 569, "r"),
    ("plate-private-sm", "kit1", 90, 431, 303, 481, "r"),
    ("medallion-suits", "kit1", 299, 446, 564, 714, "r"),
    ("rule-band", "kit1", 35, 602, 276, 648, "r"),
    ("rule-flower-l", "kit1", 35, 663, 276, 698, "r"),
    ("ribbon-gold", "kit1", 565, 434, 769, 489, "r"),
    ("corner-blue-br", "kit1", 688, 428, 828, 569, "r"),
    ("rule-gem", "kit1", 579, 590, 836, 650),
    ("rule-flower2", "kit1", 579, 654, 836, 708),
    ("bar-metal", "kit1", 30, 715, 437, 811),
    ("panel-tall", "kit1", 454, 731, 609, 958),
    ("wheel-gold", "kit1", 613, 738, 833, 961),
    ("panel-sm-a", "kit1", 30, 814, 227, 955),
    ("panel-sm-b", "kit1", 239, 815, 437, 955),
    ("felt-round-sm", "kit1", 29, 961, 195, 1128, "r"),
    ("felt-oval-sm", "kit1", 203, 966, 446, 1123, "r"),
    ("plate-turn", "kit1", 454, 973, 662, 1048),
    ("plate-offer-sm", "kit1", 672, 965, 836, 1029),
    ("crown", "kit1", 459, 1048, 550, 1118),
    ("plate-predict", "kit1", 551, 1050, 668, 1117),
    ("medal-star", "kit1", 669, 1041, 751, 1125),
    ("corner-sm", "kit1", 747, 1035, 835, 1123, "r"),
    # ---------------- kit2: avatars, buttons ----------------
    ("avatar-self", "kit2", 21, 22, 228, 234, "r"),
    ("avatar-gray", "kit2", 235, 22, 424, 235, "r"),
    ("avatar-gold", "kit2", 439, 23, 627, 235, "r"),
    ("avatar-hex2", "kit2", 629, 22, 848, 235, "r"),
    ("btn-ready", "kit2", 27, 246, 199, 314),
    ("btn-searching", "kit2", 212, 251, 474, 308),
    ("btn-pass", "kit2", 490, 251, 652, 308),
    ("btn-offer", "kit2", 670, 251, 832, 308),
    ("wheel-color", "kit2", 31, 328, 247, 594, "r"),
    ("coins-plus", "kit2", 272, 340, 428, 460, "r"),
    ("coin-dollar", "kit2", 445, 351, 542, 449),
    ("coins-usdt", "kit2", 569, 340, 721, 461, "r"),
    ("token-usdt", "kit2", 733, 351, 831, 449),
    ("chest-open", "kit2", 398, 469, 604, 600, "r"),
    ("chest-closed", "kit2", 269, 487, 384, 592),
    ("gift-red", "kit2", 617, 480, 721, 592),
    ("gift-blue", "kit2", 727, 480, 832, 592),
    # ---------------- kit2: card faces ----------------
    ("card-a-heart", "kit2", 30, 612, 142, 768),
    ("card-face2", "kit2", 148, 612, 261, 768),
    ("card-face3", "kit2", 266, 612, 379, 768),
    ("card-face4", "kit2", 384, 612, 497, 768),
    ("card-joker-b", "kit2", 498, 608, 620, 773),
    ("fan-spades", "kit2", 626, 606, 836, 770, "r"),
    # ---------------- kit2: pips, chat, small icons ----------------
    ("pip-heart-red", "kit2", 30, 777, 116, 863),
    ("pip-spade-b", "kit2", 130, 773, 210, 864),
    ("pip-diamond-grn", "kit2", 224, 773, 298, 865),
    ("pip-club-b", "kit2", 312, 774, 394, 864),
    ("icon-jester", "kit2", 404, 773, 491, 867),
    ("icon-chat-pair", "kit2", 503, 783, 605, 864),
    ("icon-smile", "kit2", 632, 782, 695, 845),
    ("icon-mini-cards", "kit2", 698, 781, 768, 845),
    ("icon-thumb", "kit2", 769, 782, 832, 843),
    ("btn-chat-green", "kit2", 30, 870, 157, 933),
    ("btn-chat-blue", "kit2", 164, 870, 291, 933),
    ("btn-voice", "kit2", 298, 870, 426, 933),
    ("btn-chat-dark", "kit2", 479, 870, 595, 924),
    ("btn-invite", "kit2", 598, 849, 730, 900),
    ("btn-gift-send", "kit2", 729, 849, 834, 900),
    ("plate-turn2", "kit2", 617, 907, 835, 976, "r"),
    # ---------------- kit2: felt & trays ----------------
    ("felt-round", "kit2", 28, 940, 228, 1142, "r"),
    ("felt-oval", "kit2", 241, 946, 603, 1136, "r"),
    ("tray-a", "kit2", 619, 984, 833, 1052),
    ("tray-b", "kit2", 619, 1057, 833, 1124),
    # ---------------- card sheet: frames, rules, ribbon ----------------
    ("corner-scroll-tl", "card", 34, 34, 291, 290, "r"),
    ("corner-scroll-tr", "card", 572, 34, 829, 290, "r"),
    ("frame-plate-green", "card", 215, 80, 648, 287, "r"),
    ("corner-scroll-tl-md", "card", 90, 315, 299, 513, "r"),
    ("corner-scroll-tr-md", "card", 577, 315, 773, 510, "r"),
    ("rule-leaf", "card", 118, 533, 744, 617),
    ("rosette", "card", 305, 648, 558, 733, "u"),
    ("rule-thin-l", "card", 116, 695, 286, 718),
    ("rule-thin-r", "card", 576, 695, 747, 718),
    ("rule-scroll-c", "card", 86, 812, 778, 902, "u"),
    ("ribbon-lg", "card", 67, 921, 796, 1086, "r"),
    # ---------------- medallion sheet ----------------
    ("medallion-round", "mdln", 135, 135, 888, 888, "r"),
]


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


def components(mask, min_area=60):
    """8-connected union-find labelling -> list of (x0,y0,x1,y1,area)."""
    h, w = mask.shape
    idx = -np.ones((h, w), dtype=np.int32)
    ys, xs = np.nonzero(mask)
    n = int(ys.size)
    if n == 0:
        return []
    idx[ys, xs] = np.arange(n, dtype=np.int32)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        y2, x2 = ys + dy, xs + dx
        ok = (y2 >= 0) & (y2 < h) & (x2 >= 0) & (x2 < w)
        for u, v in zip(idx[ys[ok], xs[ok]].tolist(), idx[y2[ok], x2[ok]].tolist()):
            if v >= 0:
                ra, rb = find(u), find(v)
                if ra != rb:
                    parent[rb] = ra
    roots = np.array([find(i) for i in range(n)], dtype=np.int64)
    _, inv = np.unique(roots, return_inverse=True)
    out = []
    for k in np.nonzero(np.bincount(inv) >= min_area)[0]:
        sel = inv == k
        x0, x1 = int(xs[sel].min()), int(xs[sel].max())
        y0, y1 = int(ys[sel].min()), int(ys[sel].max())
        out.append((x0, y0, x1, y1, int(sel.sum())))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    cache = {}
    only = sys.argv[1:]
    rows = []
    for spec in PIECES:
        name, key, x0, y0, x1, y1 = spec[:6]
        mode = spec[6] if len(spec) > 6 else "c"
        if only and not any(o in name for o in only):
            continue
        if key not in cache:
            cache[key] = np.asarray(
                Image.open(os.path.join(SRC, SHEETS[key])).convert("RGBA"),
                dtype=np.uint8)
        sheet = cache[key]
        H, W = sheet.shape[:2]
        cx0, cy0 = max(0, x0), max(0, y0)
        cx1, cy1 = min(W - 1, x1), min(H - 1, y1)
        if mode in ("c", "u"):
            sub = sheet[cy0:cy1 + 1, cx0:cx1 + 1, 3] > 60
            comps = components(sub, 60)
            if comps:
                if mode == "c":
                    mx, my = (cx0 + cx1) / 2.0, (cy0 + cy1) / 2.0
                    best = min(comps, key=lambda c: (abs((c[0] + c[2]) / 2 - mx) +
                                                     abs((c[1] + c[3]) / 2 - my)))
                else:
                    # union of every blob inside the rect (multi-part piece)
                    best = (min(c[0] for c in comps), min(c[1] for c in comps),
                            max(c[2] for c in comps), max(c[3] for c in comps), 0)
                cx0, cy0 = cx0 + best[0] - 1, cy0 + best[1] - 1
                cx1, cy1 = cx0 + (best[2] - best[0]) + 3, cy0 + (best[3] - best[1]) + 3
                cx0, cy0 = max(0, cx0), max(0, cy0)
                cx1, cy1 = min(W - 1, cx1), min(H - 1, cy1)
        piece = feather(Image.fromarray(sheet[cy0:cy1 + 1, cx0:cx1 + 1], "RGBA"))
        piece.save(os.path.join(OUT, name + ".png"))
        rows.append((name, key, cx0, cy0, cx1, cy1, piece.width, piece.height))
        print("%-18s %-5s %4d,%4d -> %4d,%4d  %dx%d" %
              (name, key, cx0, cy0, cx1, cy1, piece.width, piece.height))
    print("pieces: %d" % len(rows))


if __name__ == "__main__":
    main()
