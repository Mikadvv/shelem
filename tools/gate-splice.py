"""Replace the lock-screen CSS block in home.html with the new PSD-layered one.

The gate is the owner's own Photoshop separation (`seprated items - Copy.psd`)
laid back down as five real layers, so this block is pure geometry: every piece
is a fraction of the 864x1152 design canvas.

Run:  python tools/gate-splice.py            (writes home.html in place)
      python tools/gate-splice.py --check     (report only, write nothing)
"""
import io
import re
import sys

HOME = r"D:\shelem\backend\cmd\play\home.html"

START = ".hgate{position:fixed;top:0;bottom:0;left:50%;right:auto;transform:translateX(-50%);"
END = ".gate-dev{margin:calc(var(--g)*.006) 0 0;font-size:calc(var(--g)*.017);"

NEW = '''/* ── the lock screen (the owner's own PSD, laid back down layer by layer) ───
   `seprated items - Copy.psd` is the design: a flat navy backing, a teal damask
   field with a gold filigree border, the three players with their card fans, the
   «لایو شلم» lockup and the login panel.  Those five layers were exported as
   psd-bg / g-frame / g-cast / g-panel / g-logo, so this screen IS the owner's
   artwork rather than a CSS impression of it — no gradients stand in for any
   part of it.  Every piece is placed as a fraction of the 864x1152 design
   canvas, so the whole screen scales as one picture and the invisible hotspots
   over the painted buttons stay welded to their sockets at any size.
   The design is 3:4, taller than a phone, so `--g` fits it by HEIGHT: the sheet
   is never cropped, and psd-bg still covers the gutters edge to edge. */
/* the page is RTL, so `inset:0` with a fixed width would pin this strip to the
   right edge; anchor it at the middle instead so the sheet always sits centred. */
.hgate{position:fixed;top:0;bottom:0;left:50%;right:auto;transform:translateX(-50%);
  z-index:200;display:none;align-items:center;justify-content:center;overflow:hidden;
  --g:min(100vw,calc(100dvh * .75));
  --dh:calc(var(--g) * 1.33333);
  background:#000a14}
/* the PSD's own navy, edge to edge: covers the gutters the 3:4 sheet leaves on a
   wider screen, so the gate is full-bleed however the window is shaped */
.hgate-bg{position:absolute;inset:0;pointer-events:none;
  background:#000a14 url("/assets/ui-g/psd-bg.png") center/cover no-repeat}
/* the design canvas itself: 864x1152, i.e. exactly 3:4 */
.gate-stage{position:relative;width:var(--g);height:var(--dh);margin:0}
/* each piece sits at its own rect inside that canvas, in the PSD's own stacking
   order: backing under frame, and frame < cast < panel < logo. */
.gate-lay{position:absolute;background-repeat:no-repeat;background-size:100% 100%;
  pointer-events:none}
.gate-frame{left:12.5000%;top:0;width:75.0000%;height:100.0000%;
  background-image:url("/assets/ui-g/g-frame.png")}
.gate-cast{left:18.0556%;top:44.3576%;width:63.8889%;height:20.5729%;z-index:2;
  background-image:url("/assets/ui-g/g-cast.png")}
.gate-panel{left:21.5278%;top:61.7188%;width:56.9444%;height:33.0729%;z-index:3;
  background-image:url("/assets/ui-g/g-panel.png")}
/* the lockup draws last, so «لایو شلم» always sits on top */
.gate-logo{left:20.8333%;top:9.7222%;width:57.8704%;height:32.4653%;z-index:4;
  background-image:url("/assets/ui-g/g-logo.png")}
body.gated .hgate{display:flex}
body.gated .hrest{display:none}
body.gated .hbar{display:none}
/* the two doors and the acceptance box are painted ON the panel plate, so their
   hotspots are fractions OF THE PANEL box (56.9444% x 33.0729% of the stage):
   invisible, but real buttons over the painted ones. */
.gate-hit{display:block;position:absolute;z-index:5;margin:0;padding:0;border:0;
  background:transparent;cursor:pointer;font-family:inherit;color:transparent;
  -webkit-tap-highlight-color:transparent;border-radius:calc(var(--g) * .028)}
#gateGoogle{left:6.50%;top:22.05%;width:87.80%;height:24.93%}
#gateGuest{left:5.89%;top:53.54%;width:83.54%;height:23.62%}
.gate-hit:active{background:rgba(255,255,255,.13)}
.gate-hit:focus-visible{outline:2px solid var(--gold-hi);outline-offset:2px}
/* the acceptance box the panel paints empty: a real checkbox over it, so the
   tick belongs to the player and not to the artwork */
.gate-rules{position:absolute;z-index:5;left:72.97%;top:71.92%;width:7.52%;height:8.66%;
  margin:0;padding:0;cursor:pointer;appearance:none;-webkit-appearance:none;
  background:transparent;border:0;display:flex;align-items:center;justify-content:center;
  font-family:inherit;font-size:calc(var(--g) * .030);line-height:1;
  color:#8ff0c8;text-shadow:0 0 calc(var(--g) * .008) #04121c}
.gate-rules:checked::after{content:"\\2713"}
.gate-rules:focus-visible{outline:2px solid var(--gold-hi);outline-offset:1px}
/* the panel paints its own footer caption («بازی ۴ نفره شلم آنلاین…»), so it is
   NOT drawn twice here; this strip carries only what the sheet cannot say. */
.gate-extra{position:absolute;left:0;right:0;top:calc(100% + var(--g) * .012);z-index:5;
  display:flex;flex-direction:column;align-items:center;gap:calc(var(--g) * .004);
  text-align:center;pointer-events:none}
.gate-note{margin:0;font-size:calc(var(--g) * .021);line-height:1.6;
  color:rgba(211,231,226,.78);text-shadow:0 1px 3px rgba(0,0,0,.85)}
.gate-dev{margin:0;font-size:calc(var(--g) * .019);
  color:rgba(211,231,226,.55);text-shadow:0 1px 3px rgba(0,0,0,.85)}
/* the sheet is taller than a phone, so a short window would push that strip off
   the bottom edge; crop it rather than shrink the sheet to make room for it. */
@media (max-aspect-ratio:3/4){.gate-extra{display:none}}
@media (max-height:560px){.gate-extra{display:none}}'''


def main():
    check = "--check" in sys.argv
    src = io.open(HOME, encoding="utf-8").read()
    i = src.find(START)
    if i < 0:
        raise SystemExit("start marker not found")
    j = src.find(END)
    if j < 0:
        raise SystemExit("end marker not found")
    j += len(END)
    close = src.find("}", j)          # the rest of that one declaration
    if close < 0 or close - j > 120:
        raise SystemExit("end marker not closed")
    j = close + 1
    old = src[i:j]
    out = src[:i] + NEW + src[j:]
    print("replacing %d chars with %d" % (len(old), len(NEW)))
    print("old head: %r" % old[:70])
    print("old tail: %r" % old[-70:])
    # the block must be balanced: every brace opened inside is closed inside
    if old.count("{") != old.count("}"):
        raise SystemExit("refusing: old block braces unbalanced")
    if NEW.count("{") != NEW.count("}"):
        raise SystemExit("refusing: new block braces unbalanced")
    if check:
        print("check only, nothing written")
        return
    io.open(HOME, "w", encoding="utf-8", newline="").write(out)
    print("written, %d -> %d chars" % (len(src), len(out)))


if __name__ == "__main__":
    main()
