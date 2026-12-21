"""Put the owner's grounds where they belong.  Idempotent.

The owner's instruction: «بکگراند Gemini_Generated_Image.jpeg هم برای این صفحات خانه
بذار بکگراند توی فایل پی اس دی هم برای میز بذار».

* The **home** screens (lobby, table select, matchmaking — all of home.html) stand on
  `Gemini_Generated_Image.jpeg`, the 756x1344 damask page: a teal-to-green field with
  two medallions and a gold frame.  It replaces the grey stone plate the lobby used,
  the cream grid the table select used and the felt photo the matchmaking screen
  borrowed, so the three screens are now one room.
* The **table** stands on the background inside the table PSD: its flat `Layer 3`
  (#000a14, 864x1152, fully opaque) with the photo `Gemini_Generated_Image (1).jpeg`
  over it — a file already in the kit as `ui-t/t-ground.jpg`, so only the reference
  changes.  Both are grounds, so both are fit to the screen with 100% 100%; every
  other piece of the table keeps its own aspect ratio.

The one thing dropped is the dusk wash over the matchmaking ground: it existed to make
a busy photo read as a stage, and there is no photo to tame any more.
"""
import io
import os
import shutil

SRC = r"D:\shelem\استایل جدید\Gemini_Generated_Image.jpeg"
HOME_ASSET = r"D:\shelem\backend\cmd\play\web\assets\ui-h\home-ground.jpg"
HOME = r"D:\shelem\backend\cmd\play\home.html"
TABLE = r"D:\shelem\backend\cmd\play\table.html"
GROUND = 'url("/assets/ui-h/home-ground.jpg") center center/100% 100% no-repeat'

EDITS = [
    (HOME,
     '  background:#8f8a79 url("/assets/ui-h/h-plate.png") center center/100% 100% no-repeat;',
     '  background:#0c2b2b ' + GROUND + ';'),
    (HOME,
     """  background-color:#f3f2ef;
  background-image:
    repeating-linear-gradient(135deg,rgba(120,110,95,.055) 0 .5px,transparent .5px 3px),
    repeating-linear-gradient(45deg,rgba(120,110,95,.04) 0 .5px,transparent .5px 4px);""",
     '  background:#0c2b2b ' + GROUND + ';'),
    (HOME,
     '  background:url("/assets/ui-t/t-ground-sheet.jpg") center center/100% 100% no-repeat,#83847a;',
     '  background:#0c2b2b ' + GROUND + ';'),
    (HOME,
     """/* the dusk wash: the navy banner and the gold trim have to read as a lit sign
   over a photo, and the felt keeps its own light for the deal */
.mm::before{
  content:"";position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(180deg,rgba(7,11,20,.50),rgba(7,11,20,.34) 40%,rgba(7,11,20,.56));
}
""",
     ""),
    (HOME,
     """   The sheet's own backdrop is transparent (which is why the cut-outs have such
   clean alpha), so this screen stands on the ground of the felt it leads to: a
   table waiting for players and a table that has dealt are the same room.""",
     """   The sheet's own backdrop is transparent (which is why the cut-outs have such
   clean alpha), so this screen stands on the house ground — the same damask page
   the lobby and the table list stand on."""),
    (TABLE,
     '.app{background:url("/assets/ui-t/t-ground-sheet.jpg") center center/100% 100% no-repeat,#83847a}',
     '.app{background:#000a14 url("/assets/ui-t/t-ground.jpg") center center/100% 100% no-repeat}'),
]


def main():
    if not os.path.exists(HOME_ASSET):
        shutil.copyfile(SRC, HOME_ASSET)
        print("copied ground ->", HOME_ASSET, os.path.getsize(HOME_ASSET), "bytes")
    else:
        print("ground already copied ->", os.path.getsize(HOME_ASSET), "bytes")

    for path, old, new in EDITS:
        with io.open(path, "r", encoding="utf-8") as f:
            src = f.read()
        if new and new in src and old not in src:
            print("SKIP (already applied):", os.path.basename(path), "|", old.strip().splitlines()[0][:60])
            continue
        if src.count(old) != 1:
            print("!! pattern found %d times (expected 1) in %s: %r"
                  % (src.count(old), os.path.basename(path), old[:70]))
            continue
        src = src.replace(old, new)
        with io.open(path, "w", encoding="utf-8", newline="") as f:
            f.write(src)
        print("patched", os.path.basename(path), "|", old.strip().splitlines()[0][:60])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
