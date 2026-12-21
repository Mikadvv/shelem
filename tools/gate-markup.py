"""Replace the lock-screen markup in home.html with the PSD-layer version.

The five pieces are the owner's own PSD layers, so the markup is just those
layers in canvas order plus the real controls over the painted sockets: two
buttons (Google / guest) and the acceptance checkbox.  The footer caption is
baked into the panel art, so it is deliberately NOT repeated in the DOM.

Run:  python tools/gate-markup.py            (writes home.html in place)
      python tools/gate-markup.py --check     (report only, write nothing)
"""
import io
import sys

HOME = r"D:\shelem\backend\cmd\play\home.html"

START = '      <img class="gate-corner tl"'
END = '${H.me.devSignIn ? `<p class="gate-dev">نسخهٔ آزمایشی: ورود گوگل شبیه‌سازی می‌شود.</p>` : ""}'

NEW = '''      <div class="hgate-bg" aria-hidden="true"></div>
      <div class="gate-stage">
        <img class="gate-lay gate-frame" src="/assets/ui-g/g-frame.png" alt="" aria-hidden="true">
        <img class="gate-lay gate-cast" src="/assets/ui-g/g-cast.png" alt="" aria-hidden="true">
        <div class="gate-lay gate-panel">
          <button class="gate-hit" id="gateGoogle" aria-label="ورود با حساب گوگل"></button>
          <button class="gate-hit" id="gateGuest" aria-label="ورود به عنوان مهمان"></button>
          <input class="gate-rules" id="gateRules" type="checkbox"
                 aria-label="با ورود، قوانین بازی را می‌پذیریم">
        </div>
        <img class="gate-lay gate-logo" src="/assets/ui-g/g-logo.png" alt="لایو شلم">
        <div class="gate-extra">
          <p class="gate-note">با ورود ${nf(250)} سکه هدیه می‌گیرید و می‌توانید در لیگ‌ها بازی کنید.</p>
          ${H.me.devSignIn ? `<p class="gate-dev">نسخهٔ آزمایشی: ورود گوگل شبیه‌سازی می‌شود.</p>` : ""}
        </div>
      </div>'''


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
    old = src[i:j]
    out = src[:i] + NEW + src[j:]
    print("replacing %d chars with %d" % (len(old), len(NEW)))
    print("old head: %r" % old[:60])
    print("old tail: %r" % old[-60:])
    for need in ("gateGoogle", "gateGuest", "gateRules", 'id="hGate"'):
        print("new has %-12s %s" % (need, need in NEW or need in src))
    if check:
        print("check only, nothing written")
        return
    io.open(HOME, "w", encoding="utf-8", newline="").write(out)
    print("written, %d -> %d chars" % (len(src), len(out)))


if __name__ == "__main__":
    main()
