"""The lobby's live strip («میز شما …») is a nowrap flex row; at a fixed 16px its
three fields no longer fit the strip's own width and painted over each other.
Sizing it in --W units — like every other piece of the art — keeps the fit true on
any phone, because the strip and the type then scale together.  Idempotent."""

import io

HOME = r"D:\shelem\backend\cmd\play\home.html"
MARK = "/* the live strip inside the lobby's room bar"

CSS = MARK + " ---------------------------------------------------\n" \
    "     The strip's cells are drawn art; the words that go in them are live, so they\n" \
    "     are measured against the *same* ruler as the art (--W) and never wrap: at any\n" \
    "     phone width the three fields scale with the bar instead of colliding. */\n" \
    "  .hlive .hr-table{font-size:calc(var(--W)*.0314);gap:calc(var(--W)*.012);\n" \
    "    white-space:nowrap;flex-wrap:nowrap}\n" \
    "  .hlive .hr-table > *{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n"

with io.open(HOME, "r", encoding="utf-8") as f:
    src = f.read()

if MARK in src:
    print("SKIP: the strip rule is already there")
else:
    at = src.rindex("</style>")
    src = src[:at] + CSS + src[at:]
    with io.open(HOME, "w", encoding="utf-8", newline="") as f:
        f.write(src)
    print("rule inserted at", at, "->", len(src), "chars")
