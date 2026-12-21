"""Harvest the owner's hand-cut art into the app's `web/assets/ui/` kit.

    python tools/harvest-live.py [--psd-out DIR] [--dst DIR] [--list]

Two sources, because the owner handed over two kinds of file:

1. **`seprated items.psd`** â€” the game screen with every element already cut by
   hand into its own layer. A layer carries its own mask and its own rectangle,
   which is exactly what a generated sheet lacks: nothing has to be guessed at,
   so nothing neighbouring gets dragged in. `tools/psd-extract.py` exports the
   layers; this file names the ones that are elements and copies them into the
   app under `p-*` names.

2. **the neutral-grey sheets** â€” an element photographed on a flat grey canvas
   (`Gemini_Generated_Image (2)..(6).png`, and the navy card back in
   `Gemini_Generated_Image.jpeg`). Flat grey is keyed out here, and the panel is
   found as the widest solid band of non-grey so the stray caption text under it
   is not pulled in.

Run with `--list` to print the map and write nothing.
"""
import os
import shutil
import sys

import numpy as np
from PIL import Image, ImageFilter

def find_sheets():
    """The owner's folder is named in Persian, and a source file should not have
    to spell that out: a literal here is one Windows codepage away from turning
    into mojibake and taking every path in the tool with it (it did). The folder
    is found by what is in it instead."""
    for name in os.listdir(r"D:\shelem"):
        path = os.path.join(r"D:\shelem", name)
        if os.path.isdir(path) and os.path.exists(os.path.join(path, "seprated items.psd")):
            return path
    return ""


SRC = find_sheets()
PSD_OUT = r"D:\shelem\.psd-out"
DST = r"D:\shelem\backend\cmd\play\web\assets\ui"

# ---- 1. the PSD layers worth having -----------------------------------------
# (destination name, layer index in the PSD, what it is). The index is what
# tools/psd-extract.py wrote into the file name (L<index>_...), so this table is
# the only place the mapping lives.
PSD = [
    ("p-logo",            1, "brand lockup: crown + fanned aces + joker + Â«Ù„Ø§ÛŒÙˆ Ø´Ù„Ù… SHELEM LIVEÂ»"),
    ("p-logo-sm",       131, "the same lockup, tighter, on its plate"),
    ("p-title-plate",    79, "Â«Ù„Ø§ÛŒÙˆ Ø´Ù„Ù… - Shelem LiveÂ» on its dark plaque"),
    ("p-ribbon",         46, "wide gold ribbon banner, empty"),
    ("p-ribbon-sm",      90, "small gold ribbon banner, empty"),
    ("p-cartouche",      52, "green ornate cartouche plate, empty"),
    ("p-mandala",        87, "teal damask round ornament"),
    ("p-oval-felt",      61, "green oval plate in a gold border, empty"),
    ("p-oval-felt-2",    27, "green oval plate, plainer border, empty"),
    ("p-round-felt",     26, "green round plate in a gold border, empty"),
    ("p-divider-a",      77, "divider: gold scrollwork around a small green plate"),
    ("p-divider-b",      47, "divider: gold rule with a centre ornament"),
    ("p-divider-c",      48, "divider: long gold rule"),
    ("p-divider-d",      49, "divider: gold rule with a flower centre"),
    ("p-corner-tr",      53, "gold corner flourish (right)"),
    ("p-corner-tl",      54, "gold corner flourish (left)"),
    ("p-corner-tl2",     51, "gold corner flourish, heavier (left)"),
    ("p-corner-tr2",     50, "gold corner flourish, heavier (right)"),
    ("p-cards-royal",   112, "fanned royal hearts (A K Q J)"),
    ("p-cards-back",     59, "fanned ornate card backs"),
    ("p-wheel",           3, "Â«Ú¯Ø±Ø¯ÙˆÙ†Ù‡ Ø´Ø§Ù†Ø³Â» prize wheel on its stand"),
    ("p-dial",           65, "gold compass dial with two cards on it"),
    ("p-avatar-round",   16, "round player frame: LIVE badge, mic, cam, star, name plate"),
    ("p-avatar-oct",     19, "octagonal player frame, same furniture"),
    ("p-avatar-card-a",  18, "rounded-square player frame (Â«Ú©Ø§Ù…Ø¨ÛŒØ²Â»)"),
    ("p-avatar-card-b",  17, "rounded-square player frame (Â«Ø³Ø§Ø±Ø§Â»)"),
    ("p-card-tray",      58, "gold card tray / holder"),
    ("p-coins",          11, "stack of gold coins"),
    ("p-coins-t",         9, "stack of green T-coins"),
    ("p-btn-red",       134, "red capsule button Â«Ù„ØºÙˆ Ø¬Ø³ØªØ¬ÙˆÂ»"),
    ("p-btn-gold",      109, "gold capsule button Â«Ù„ÛŒÚ¯ Ø´Ù„Ù…Â»"),
    ("p-btn-gold-2",    133, "gold capsule button, plainer frame"),
    ("p-btn-google",    104, "white capsule button Â«ÙˆØ±ÙˆØ¯ Ø¨Ø§ Ø­Ø³Ø§Ø¨ Ú¯ÙˆÚ¯Ù„Â»"),
    ("p-toggle-joker",  103, "two-segment joker toggle Â«Ø¨Ø¯ÙˆÙ† Ø¬ÙˆÚ©Ø± / Ø¨Ø§ Ø¬ÙˆÚ©Ø±Â»"),
    ("p-btn-ready",      15, "green capsule button Â«Ø¢Ù…Ø§Ø¯Ù‡Â»"),
    ("p-tray",           28, "gold wooden control tray, empty"),
    ("p-plaque-green",   88, "small green plaque with gold ends, empty"),
    ("p-plaque-lineup", 108, "green plaque Â«Ø¨Ø§Ø²ÛŒ Ø¢Ù†Ù„Ø§ÛŒÙ† Û´ Ù†ÙØ±Ù‡Â»"),
    ("p-plaque-private", 105, "blue plaque Â«Ù…ÛŒØ² Ø®ØµÙˆØµÛŒÂ»"),
    ("p-plaque-hokm",   102, "green plaque Â«Ø§Ù†ØªØ®Ø§Ø¨ Ø­Ú©Ù… / Ø¨Ø§Ø²ÛŒ Ú©Ø§Ø±ØªÂ»"),
    ("p-plaque-turn",    66, "gold plaque Â«Ù†ÙˆØ¨Øª Ø´Ù…Ø§Ø³ØªÂ»"),
]

# ---- 2. elements sitting on a flat grey canvas -------------------------------
# (destination name, source file, what it is). `band` picks the widest solid
# horizontal band of non-grey instead of the whole non-grey bbox â€” the sheets
# carry a stray line of gold caption under the panel, and a bbox would swallow it.
GREY = [
    ("p-login-panel",  "Gemini_Generated_Image (4).png", "gate panel: Google + guest + terms", "band"),
    ("p-login-empty",  "Gemini_Generated_Image (5).png", "the same panel, empty", "band"),
    ("p-login-empty2", "Gemini_Generated_Image (6).png", "the same panel, empty, two rows", "band"),
    ("p-cast",         "Gemini_Generated_Image (3).png", "the three characters, fanned with cards", "bbox"),
    ("p-logo-alt",     "Gemini_Generated_Image (2).png", "the brand lockup again, on grey", "bbox"),
]


def key_grey(im, thresh=55, feather=2):
    """Alpha 0 on the canvas, 255 on the art.

    The sheets sit on a *soft grey gradient*, not a flat colour: a bare
    threshold on the distance from the background leaves a speckle of "art"
    across the whole page (two thirds of the pixels, measured), and the element
    then measures 756x1344 â€” the size of the sheet. So the raw mask is blurred
    and cut a second time: speckle does not survive a blur, a solid panel does.
    That single step is the difference between cutting a panel out and cutting
    the sheet out.
    """
    rgb = np.asarray(im.convert("RGB")).astype(np.float32)
    ring = np.concatenate([
        rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3),
        rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    raw = Image.fromarray(((dist > thresh).astype(np.uint8) * 255), "L")
    solid = np.asarray(raw.filter(ImageFilter.BoxBlur(4))) > 128
    alpha = np.asarray(Image.fromarray(solid.astype(np.uint8) * 255, "L")
                       .filter(ImageFilter.GaussianBlur(feather)))
    out = np.dstack([rgb, alpha]).astype(np.uint8)
    return out, bg


def trim(arr, min_alpha=8, pad=1):
    ys, xs = np.nonzero(arr[:, :, 3] > min_alpha)
    if len(xs) == 0:
        return None
    x0, x1 = max(0, int(xs.min()) - pad), min(arr.shape[1], int(xs.max()) + 1 + pad)
    y0, y1 = max(0, int(ys.min()) - pad), min(arr.shape[0], int(ys.max()) + 1 + pad)
    return arr[y0:y1, x0:x1]


def widest_band(arr, min_alpha=8, frac=0.35):
    """The thickest run of rows that the art actually spans, then its columns."""
    a = arr[:, :, 3] > min_alpha
    width = a.shape[1]
    wide = a.sum(axis=1) > width * frac
    best = (0, 0, 0)
    start = None
    for y, on in enumerate(list(wide) + [False]):
        if on and start is None:
            start = y
        elif not on and start is not None:
            if y - start > best[0]:
                best = (y - start, start, y)
            start = None
    if best[0] == 0:
        return None
    _, top, bottom = best
    band = a[top:bottom]
    cols = np.nonzero(band.any(axis=0))[0]
    rows = np.nonzero(band.any(axis=1))[0]
    return arr[top + int(rows.min()):top + int(rows.max()) + 1,
               int(cols.min()):int(cols.max()) + 1]


def main(argv):
    # The source folder has a Persian name; a cp1252 console would die on the
    # very first print rather than on anything to do with the art.
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    listing = "--list" in argv

    def opt(flag, default):
        return argv[argv.index(flag) + 1] if flag in argv else default

    psd_out, dst = opt("--psd-out", PSD_OUT), opt("--dst", DST)
    print("psd layers: %s\n  -> %s\nsheets: %s\n" % (psd_out, dst, SRC))
    if listing:
        for name, idx, what in PSD:
            print("  %-18s L%03d  %s" % (name, idx, what))
        for name, src, what, mode in GREY:
            print("  %-18s %-34s [%s] %s" % (name, src, mode, what))
        return 0

    os.makedirs(dst, exist_ok=True)
    written, missing = 0, []

    for name, idx, what in PSD:
        hits = [f for f in os.listdir(psd_out) if f.startswith("L%03d_" % idx)]
        if not hits:
            missing.append("L%03d (%s)" % (idx, name))
            continue
        shutil.copyfile(os.path.join(psd_out, hits[0]), os.path.join(dst, name + ".png"))
        written += 1

    for name, src, what, mode in GREY:
        path = os.path.join(SRC, src)
        if not os.path.exists(path):
            missing.append(src)
            continue
        with Image.open(path) as im:
            arr, _ = key_grey(im)
        cut = widest_band(arr) if mode == "band" else trim(arr)
        if cut is None:
            missing.append("%s (nothing found)" % src)
            continue
        out = trim(cut) if mode == "band" else cut
        Image.fromarray(out, "RGBA").save(os.path.join(dst, name + ".png"))
        written += 1

    # The card back is a photograph of a whole card: no keying, no trimming â€”
    # it is used as a ground, so its own border is part of the design.
    back = os.path.join(SRC, "Gemini_Generated_Image.jpeg")
    if os.path.exists(back):
        shutil.copyfile(back, os.path.join(dst, "p-cardback-navy.jpg"))
        written += 1
    else:
        missing.append("Gemini_Generated_Image.jpeg")

    print("%d pieces written to %s" % (written, dst))
    if missing:
        print("MISSING: %s" % ", ".join(missing))
    return 0 if not missing else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
