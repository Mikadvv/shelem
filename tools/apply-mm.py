import io, os, sys

home = r"D:\shelem\backend\cmd\play\home.html"
base = r"D:\shelem\tools\mm"

def rd(p):
    with io.open(p, "r", encoding="utf-8") as f:
        return f.read()

def wr(p, t):
    with io.open(p, "w", encoding="utf-8", newline="") as f:
        f.write(t)

src = rd(home)
if 'id="hMatch"' in src:
    print("SKIP: the matchmaking screen is already in home.html")
    sys.exit(0)

css = rd(os.path.join(base, "mm.css"))
html = rd(os.path.join(base, "mm.html"))
js = rd(os.path.join(base, "mm.js"))

# ---- 1. the section: after the table-select section, inside #home -----------
gate = src.index('<div class="hgate"')
cut = src.rindex("</section>", 0, gate) + len("</section>")
src = src[:cut] + "\n" + html.rstrip("\n") + src[cut:]
print("html inserted at", cut)

# ---- 2. the CSS: into the last <style> block --------------------------------
style = src.rindex("</style>")
src = src[:style] + css + src[style:]
print("css inserted at", style)

# ---- 3. the JS: inside the IIFE, just before the home is shown --------------
anchor = '\n  document.body.classList.add("at-home");'
at = src.index(anchor)
src = src[:at] + "\n" + js.rstrip("\n") + src[at:]
print("js inserted at", at)

wr(home, src)
print("home.html written:", len(src), "chars")
