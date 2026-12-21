# -*- coding: utf-8 -*-
"""Paint the «لایو شلم» chrome: emerald velvet under engraved gold filigree.

Kenney's borders (tools/make-game-assets.py) are plain metal frames. The
reference art this board is cut from is a different material altogether —
deep emerald velvet, a wide engraved gold band around the edge, a jewel in
each corner, and a fourteen-point star flush with every side. None of that
survives being re-coloured from a luma mask, so it is drawn here instead.

Everything is a vector. The frames are consumed by `border-image` with
`repeat:round`, which tiles the edge slices at their *true* size rather than
stretching them, so an ornament of six paths costs six paths however wide the
element grows and stays sharp at any device pixel ratio. Sizes are chosen to
match the Kenney set they replace exactly (48x48 borders, 100x100 sheet,
190x49 bars, 45x49 squares), because table.html hard-codes a border-image
slice of 14 for the frames and 16 for the sheet.

The felt is the one raster: velvet is a grain, not a shape, and a ground has
to be tileable. It is painted from value noise with its four edges wrapped, so
it can repeat without a seam.

Run: python tools/make-live-assets.py [-o OUTDIR]
"""
import argparse
import math
import os

from PIL import Image

# ---------------------------------------------------------------- the metal

# Antique gold. The reference is not a bright yellow: it is burnished, with a
# pale highlight along a bevel and a nearly brown shadow in the engraving.
GOLD_HI = "#FFF3D2"
GOLD_LT = "#E9CE86"
GOLD = "#C9A44C"
GOLD_DK = "#8A6420"
GOLD_DP = "#5A3F0E"
GOLD_TR = "#3A2606"

# Emerald, deepest at the border and glowing at the heart of a medallion.
EM_HI = "#2E7D63"
EM = "#1E5F4A"
EM_DK = "#123F31"
EM_DP = "#0B2A21"
EM_TR = "#071A14"

INK = "rgba(4,14,10,.72)"

NS = 'xmlns="http://www.w3.org/2000/svg"'

# An engraved gold ramp. `id` is per-file so two assets inlined on one page
# never fight over a gradient name. The ramp runs light at the top, deep in the
# middle, and darker again at the foot, which is how an engraved bevel reads.
def gold_defs(gid, a=0.0, z=1.0):
    return ('<linearGradient id="%s" x1="0" y1="%s" x2="0" y2="%s">'
            '<stop offset="0" stop-color="%s"/><stop offset=".2" stop-color="%s"/>'
            '<stop offset=".52" stop-color="%s"/><stop offset=".8" stop-color="%s"/>'
            '<stop offset="1" stop-color="%s"/></linearGradient>'
            % (gid, a, z, GOLD_HI, GOLD_LT, GOLD, GOLD_DK, GOLD_DP))


def band_defs(gid="bandG"):
    """The material the gold is drawn ON. Emerald, never gold: see frame()."""
    return ('<linearGradient id="%s" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#1B5741"/><stop offset=".45" stop-color="%s"/>'
            '<stop offset="1" stop-color="%s"/></linearGradient>'
            % (gid, EM_DK, EM_DP))


def radial_defs(rid, cx, cy, r, c0, c1, c2=None):
    mid = ('<stop offset=".58" stop-color="%s"/>' % c1)
    return ('<radialGradient id="%s" cx="%s" cy="%s" r="%s">'
            '<stop offset="0" stop-color="%s"/>%s<stop offset="1" stop-color="%s"/>'
            '</radialGradient>' % (rid, cx, cy, r, c0, mid, c2 or c1))


def svg(w, h, defs, body, vb=None):
    return ('<svg %s viewBox="%s" width="%d" height="%d" preserveAspectRatio="none">'
            '<defs>%s</defs>%s</svg>'
            % (NS, vb or ("0 0 %d %d" % (w, h)), w, h, defs, body))


def star(cx, cy, points, outer, inner, rot=0.0, phase=-90.0):
    """A `points`-pointed star, as a path. An eight-point star is the reference's
    Khātem: two squares, which is what `phase` 0 and 45 give."""
    d, step = [], math.pi * 2 / points
    for i in range(points * 2):
        a = math.radians(phase) + rot + i * step / 2
        r = outer if i % 2 == 0 else inner
        d.append("%s %s" % ("M" if i == 0 else "L",
                            ("%.2f %.2f" % (cx + r * math.cos(a), cy + r * math.sin(a)))))
    return "".join(d) + "Z"


def corners(w, h, inset, draw):
    """Draw the same ornament in all four corners, right-way-up."""
    out = []
    for sx, sy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        tx, ty = (inset if sx > 0 else w - inset), (inset if sy > 0 else h - inset)
        out.append('<g transform="translate(%d %d) scale(%d %d)">%s</g>'
                   % (tx, ty, sx, sy, draw))
    return "".join(out)


def rosette(r, petals=8, ring=True, gem=True):
    """A corner jewel: petals radiating from a gem in a gold bezel."""
    out = []
    for i in range(petals):
        out.append('<path d="M0 -%d C%.2f -%.2f %.2f -%.2f 0 -%.2f '
                   'C-%.2f -%.2f -%.2f -%.2f 0 -%.2f Z" transform="rotate(%.1f)"/>'
                   % (r, r * .34, r * .30, r * .34, r * .30, r * .44,
                      r * .30, r * .30, r * .30, r * .30, r * .44, i * 360.0 / petals))
    body = ('<g fill="url(#goldG)" stroke="%s" stroke-width="%.2f">%s</g>'
            % (GOLD_TR, max(.5, r * .06), "".join(out)))
    if ring:
        body += ('<circle r="%.2f" fill="none" stroke="url(#goldG)" stroke-width="%.2f"/>'
                 % (r * .46, max(.6, r * .10)))
    if gem:
        col = "#B8273F"
        body = ('<defs>%s</defs>' % radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", col, "#4A0812")) + body
        body += ('<circle r="%.2f" fill="url(#rgem)" stroke="%s" stroke-width="%.2f"/>'
                 % (r * .28, GOLD_DP, max(.5, r * .06)))
    return body


# ------------------------------------------------------------- the borders

def frame(kind, size=(48, 48)):
    """The four frames table.html asks for, from one drawing.

    The reference's grammar, and the thing that is easy to get wrong: the
    GROUND is the emerald, and the gold is a thin engraved line drawn on it. A
    frame whose band covers most of its own height is a gold plate with a green
    hole in it, which is a different and much cheaper-looking object. So the
    band here is dark emerald, carrying a bright outline on its outside, a
    hairline on its inside, and a jewel in each corner.

    The frames are consumed by `border-image` with `repeat:round`, so an edge
    ornament is tiled at its true size and stays centred however wide the
    element grows. A `plate` — a small button — gets none: a row of jewels
    along the edge of a 44 px row is noise, not ornament. A `panel` gets one,
    because a sheet or the drawer is where the eye expects to rest.
    """
    w, h = size
    band = {"plate": 4.0, "panel": 6.0, "plaque": 5.0, "step": 4.5, "oct": 4.0}[kind]
    r = {"plate": 6.4, "panel": 7.6, "plaque": 6.8, "step": 7.0, "oct": 5.6}[kind]
    body = []
    if kind == "oct":
        c = 9
        outer = ("M%d 0 H%d L%d %d V%d L%d %d H%d L0 %d V%d Z"
                 % (c, w - c, w, c, h - c, w - c, h, c, h - c, c))
        body.append('<path d="%s" fill="url(#bandG)" stroke="url(#goldG)" stroke-width="1.4"/>'
                    % outer)
        body.append('<path d="%s" fill="none" stroke="%s" stroke-width="1.1" opacity=".8"/>'
                    % (outer, GOLD_DP))
    else:
        body.append('<rect x=".6" y=".6" width="%.1f" height="%.1f" rx="3" '
                    'fill="url(#bandG)" stroke="url(#goldG)" stroke-width="1.2"/>'
                    % (w - 1.2, h - 1.2))
        # the shadowed inner hairline: without it the band is flat, and flat is
        # what makes drawn chrome look like a colour fill
        body.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="2.5" fill="none" '
                    'stroke="%s" stroke-width="1.2" opacity=".9"/>'
                    % (band - .2, band - .2, w - 2 * band + .4, h - 2 * band + .4, GOLD_DP))
        body.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="2.5" fill="none" '
                    'stroke="url(#goldG)" stroke-width=".9" opacity=".95"/>'
                    % (band + 1.1, band + 1.1, w - 2 * band - 2.2, h - 2 * band - 2.2))
    if kind == "panel":
        # a doubled rule, so the panel reads as set into a laminated mount
        body.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="2" fill="none" '
                    'stroke="url(#goldG)" stroke-width=".7" opacity=".38"/>'
                    % (band + 3.6, band + 3.6, w - 2 * band - 7.2, h - 2 * band - 7.2))
    if kind == "plaque":
        # a notch in each side, so a plaque reads as a shield rather than a box
        body.append('<path d="M%d 1.2 l4.4 4.4 h-8.8 Z" fill="url(#goldG)" stroke="%s" '
                    'stroke-width=".5"/>' % (w / 2, GOLD_DP))
    if kind == "step":
        body.append('<rect x="9.5" y="9.5" width="%d" height="%d" rx="3" fill="none" '
                    'stroke="url(#goldG)" stroke-width="1.2" opacity=".75"/>'
                    % (w - 19, h - 19))
    if kind in ("panel", "sheet"):
        # one star flush with the middle of each side, where `repeat:round`
        # keeps it centred however many tiles the edge needs
        edge = ('<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".45"/>'
                '<circle r="1.7" fill="url(#rgem)"/>' % (star(0, 0, 14, 4.0, 2.2), GOLD_DP))
        body.append('<g opacity=".95">%s</g>' % "".join(
            '<g transform="translate(%.2f %.2f)">%s</g>' % (x, y, edge)
            for x, y in ((w / 2, 0), (w / 2, h), (0, h / 2), (w, h / 2))))
    body.append(corners(w, h, band + .6, '<g transform="scale(.58)">%s</g>' % rosette(r * 1.7)))
    defs = (gold_defs("goldG") + gold_defs("bandG") +
            radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", "#B8273F", "#4A0812"))
    return svg(w, h, defs, "".join(body))



def starpath(points, outer, inner, phase=-90.0):
    return star(0, 0, points, outer, inner, phase=phase)


# --------------------------------------------------------------- the chrome

def sheet():
    """The panel behind a sheet: a mount, not a button.

    `border-image-slice:16 fill` means the 16 px border is drawn at whatever
    width CSS asks for and everything between is tiled — so this drawing has to
    be almost entirely ground. The first version of it was a wide gold band on a
    100 px square, which at a 26 px border covered the whole sheet in gold. Here
    the band is 16 px of emerald carrying gold outlines and one jewel.
    """
    w = h = 100
    body = []
    body.append('<rect x=".6" y=".6" width="98.8" height="98.8" rx="6" fill="url(#bandG)" '
                'stroke="url(#goldG)" stroke-width="1.2"/>')
    body.append('<rect x="16.6" y="16.6" width="66.8" height="66.8" rx="4" fill="none" '
                'stroke="%s" stroke-width="1.4" opacity=".9"/>' % GOLD_DP)
    body.append('<rect x="18.4" y="18.4" width="63.2" height="63.2" rx="3" fill="none" '
                'stroke="url(#goldG)" stroke-width="1" opacity=".9"/>')
    # one star flush with the middle of each side and one at each corner of the
    # inner well, so a sheet edge has something to look at and a corner does not
    # collide with the tile seam
    edge = ('<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".45"/>'
            '<circle r="1.9" fill="url(#rgem)"/>' % (star(0, 0, 14, 5.2, 2.8), GOLD_DP))
    body.append('<g opacity=".95">%s</g>' % "".join(
        '<g transform="translate(%.2f %.2f)">%s</g>' % (x, y, edge)
        for x, y in ((w / 2, 0), (w / 2, h), (0, h / 2), (w, h / 2))))
    # a corner jewel has to stay inside its own corner square (slice 16), or
    # `border-image` stretches it into a blob at the widths CSS asks for
    body.append(corners(w, h, 4.2, '<g transform="scale(.52)">%s</g>' % rosette(9.5)))
    defs = (gold_defs("goldG") + band_defs() +
            radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", "#B8273F", "#4A0812"))
    return svg(w, h, defs, "".join(body))


def bar(pressed=False, size=(190, 49)):
    """The long face of a button: a rolled gold edge around an emerald inlay.

    All gold was the second mistake — a row of them makes a column of brass
    plates, and it fights the sheet it sits in. Only the rail is gold; the field
    is the board's own emerald, so a stack of buttons reads as one material.
    """
    w, h = size
    h = 45 if pressed else 49
    d = "url(#goldP)" if pressed else "url(#goldG)"
    body = []
    body.append('<rect x="1" y="1.6" width="%.1f" height="%.1f" rx="%.1f" fill="%s" '
                'stroke="%s" stroke-width="1.5"/>' % (w - 2, h - 3.2, h / 2 - 2, d, GOLD_DP))
    body.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="%.1f" '
                'fill="url(#fieldG)" stroke="%s" stroke-width="1.1"/>'
                % (3.6, 4.6, w - 7.2, h - 9.2, (h - 9.2) / 2, GOLD_DP))
    body.append('<rect x="4.9" y="5.9" width="%.1f" height="%.1f" rx="%.1f" fill="none" '
                'stroke="url(#railG)" stroke-width=".9" opacity=".7"/>'
                % (w - 9.8, h - 11.8, (h - 11.8) / 2))
    if not pressed:
        body.append('<path d="M7.5 %.1f Q%d 2.4 %d %.1f" fill="none" stroke="%s" '
                    'stroke-width="1.5" opacity=".7"/>'
                    % (h * .40, w / 2, w - 7.5, h * .40, GOLD_HI))
    # a jewel at each end, sunk into the rail
    body.append('<g opacity=".95">%s</g>' % "".join(
        '<g transform="translate(%.1f %.1f)">%s</g>'
        % (x, h / 2, '<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".4"/>'
                     '<circle r="2.4" fill="url(#rgem)"/>' % (star(0, 0, 14, 6.2, 3.1), GOLD_DP))
        for x in (h / 2 + .5, w - h / 2 - .5)))
    defs = (gold_defs("goldG") + gold_defs("goldP", .35, .55) + gold_defs("railG") +
            band_defs("fieldG") +
            radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", "#B8273F", "#4A0812"))
    return svg(w, h, defs, "".join(body))


def square(pressed=False, size=(45, 49)):
    """A small square button: the rail of a `bar` folded into a lozenge, with
    one eight-point star sunk in the middle."""
    w, h = size
    h = 45 if pressed else 49
    d = "url(#goldP)" if pressed else "url(#goldG)"
    body = []
    body.append('<path d="M%.1f 2 H%.1f L%d %.1f V%.1f L%.1f %d H%.1f L2 %.1f V%.1f Z" '
                'fill="%s" stroke="%s" stroke-width="1.4"/>'
                % (6, w - 6, w, 6, h - 6, w - 6, h, 6, h - 6, 6, d, GOLD_DP))
    body.append('<path d="M%.1f 5 H%.1f L%d %.1f V%.1f L%.1f %d H%.1f L5 %.1f V%.1f Z" '
                'fill="url(#fieldG)" stroke="%s" stroke-width="1"/>'
                % (10, w - 10, w - 3.4, 9.4, h - 9.4, w - 10, h - 3.4, 10, h - 9.4, 9.4, GOLD_DP))
    body.append('<g transform="translate(%.1f %.1f)" opacity=".95">'
                '<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".4"/>'
                '<circle r="2" fill="url(#rgem)"/></g>'
                % (w / 2, h / 2, star(0, 0, 8, 7.4, 3.5), GOLD_DP))
    defs = (gold_defs("goldG") + gold_defs("goldP", .35, .55) + gold_defs("railG") +
            band_defs("fieldG") +
            radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", "#B8273F", "#4A0812"))
    return svg(w, h, defs, "".join(body))


# --------------------------------------------------------------- the weave

def pattern():
    """The overlay pattern: a woven twill with a faint star where the ribs
    cross. `pat-a` is composited over the velvet at `mix-blend-mode:overlay`, so
    it has to stay light — it is a sheen on the cloth, not a rug laid on it. The
    first version put a big star in every cell and the felt came out looking
    like a starfield; the medallions here are 11 px in a 64 px cell, and only
    ever at a low alpha."""
    n = 256
    body = ['<rect width="256" height="256" fill="none"/>']
    # the woven grid: a bright thread, then a shadowed one beside it
    for i in range(0, n + 1, 16):
        body.append('<path d="M%d 0 V256 M0 %d H256" stroke="%s" stroke-width="1.4" opacity=".20"/>'
                    % (i, i, GOLD))
    for i in range(4, n + 1, 16):
        body.append('<path d="M%d 0 V256 M0 %d H256" stroke="%s" stroke-width="1" opacity=".10"/>'
                    % (i, i, GOLD_HI))
    for i in range(8, n + 1, 16):
        body.append('<path d="M%d 0 V256 M0 %d H256" stroke="%s" stroke-width="1.6" opacity=".14"/>'
                    % (i, i, EM_DP))
    # a small star where the ribs cross
    for y in range(0, n + 1, 64):
        for x in range(0, n + 1, 64):
            body.append('<g transform="translate(%d %d)" fill="none" stroke="%s" stroke-width="1" '
                        'opacity=".30"><path d="%s"/></g>'
                        % (x, y, GOLD, star(0, 0, 8, 11, 5.2)))
    for y in range(32, n, 64):
        for x in range(32, n, 64):
            body.append('<g transform="translate(%d %d)" opacity=".22" fill="none" '
                        'stroke="%s" stroke-width=".9"><path d="%s"/></g>'
                        % (x, y, GOLD_LT, star(0, 0, 4, 5.4, 2.4)))
    return svg(n, n, "", "".join(body))


def weave():
    """The finer second layer: a woven twill, for the `--pat-b` sheen."""
    n = 256
    body = []
    for i in range(0, n + 1, 8):
        body.append('<path d="M%d 0 V256" stroke="%s" stroke-width="2.4" opacity=".16"/>' % (i, GOLD_HI))
        body.append('<path d="M0 %d H256" stroke="%s" stroke-width="2.4" opacity=".10"/>' % (i, GOLD))
    for i in range(4, n + 1, 8):
        body.append('<path d="M%d 0 V256" stroke="%s" stroke-width="1.2" opacity=".10"/>' % (i, EM_HI))
    return svg(n, n, "", "".join(body))


def card_back():
    """A card back, at the card's own 2:3. Vector, because a back is shown at
    40-90 px and a raster back at that size is a smear.

    The field is emerald and the ornament is drawn on it, which is the same rule
    as the frames: the gold outlines the field, it does not replace it. The
    emblem is the reference's medallion — an eight-point star in a ring, with a
    ruby at its heart."""
    w, h = 256, 384
    body = []
    body.append('<rect width="256" height="384" fill="url(#emG)"/>')
    body.append('<rect x="1" y="1" width="254" height="382" rx="11" fill="none" '
                'stroke="url(#goldG)" stroke-width="2.2"/>')
    body.append('<rect x="6.5" y="6.5" width="243" height="371" rx="9" fill="none" '
                'stroke="%s" stroke-width="1.6" opacity=".85"/>' % GOLD_DP)
    body.append('<rect x="12" y="12" width="232" height="360" rx="7" fill="none" '
                'stroke="url(#goldG)" stroke-width="1" opacity=".75"/>')
    body.append('<path d="%s" fill="none" stroke="url(#goldG)" stroke-width="1.1" '
                'opacity=".26"/>' % pattern_weave(w, h, 26))
    # the medallion
    body.append('<g transform="translate(128 192)">'
                '<path d="%s" fill="none" stroke="url(#goldG)" stroke-width="1.8" opacity=".9"/>'
                '<circle r="30" fill="url(#emG2)" stroke="url(#goldG)" stroke-width="2.1"/>'
                '<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".7"/>'
                '<circle r="6.5" fill="url(#rgem)" stroke="%s" stroke-width="1.2"/>'
                '</g>' % (star(0, 0, 8, 72, 33), star(0, 0, 8, 21, 9.6), GOLD_DP, GOLD_DP))
    # a jewel in each corner, and a star flush with the middle of each side
    body.append(corners(w, h, 26, '<g transform="scale(.72)">%s</g>' % rosette(14)))
    body.append('<g opacity=".92">%s</g>' % "".join(
        '<g transform="translate(%.1f %.1f)">'
        '<path d="%s" fill="url(#goldG)" stroke="%s" stroke-width=".5"/>'
        '<circle r="2.4" fill="url(#rgem)"/></g>'
        % (x, y, star(0, 0, 14, 8.2, 4.4), GOLD_DP) for x, y in
        ((w / 2, 13), (w / 2, h - 13), (13, h / 2), (w - 13, h / 2))))
    defs = (gold_defs("goldG") +
            radial_defs("emG", ".5", ".36", ".82", EM_DK, EM_DP, EM_TR) +
            radial_defs("emG2", ".5", ".42", ".7", EM_HI, EM_DK, EM_DP) +
            radial_defs("rgem", ".38", ".32", ".78", "#FFC3CC", "#B8273F", "#4A0812"))
    return svg(w, h, defs, "".join(body))


def pattern_weave(w, h, step):
    """A faint diagonal lattice, as one path: the fallback texture on the back."""
    d = []
    for x in range(-h, w + h, step):
        d.append("M%d 0 L%d %d" % (x, x + h, h))
        d.append("M%d %d L%d 0" % (x, h, x + h))
    return "".join(d)


# --------------------------------------------------------------- the velvet

def value_noise(size, cells, seed):
    """Wrapped value noise: the lattice indices are taken modulo `cells`, which
    is what makes the tile seamless rather than merely tiling."""
    import random
    rnd = random.Random(seed)
    n = cells + 1
    grid = [[rnd.random() for _ in range(n)] for _ in range(n)]
    out = [[0.0] * size for _ in range(size)]
    scale = cells / float(size)
    for y in range(size):
        fy = y * scale
        y0 = int(fy) % cells
        ty = fy - int(fy)
        ty = ty * ty * (3 - 2 * ty)
        for x in range(size):
            fx = x * scale
            x0 = int(fx) % cells
            tx = fx - int(fx)
            tx = tx * tx * (3 - 2 * tx)
            a = grid[y0][x0]
            b = grid[y0][(x0 + 1) % cells]
            c = grid[(y0 + 1) % cells][x0]
            d = grid[(y0 + 1) % cells][(x0 + 1) % cells]
            out[y][x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty
    return out


def hashf(n, salt=1.0):
    """A deterministic 0..1 from an index. Not `random`: the velvet has to come
    out byte-identical on a re-run, or every regeneration is a visual diff."""
    x = math.sin(n * 12.9898 + salt * 78.233) * 43758.5453
    return x - math.floor(x)


def thread(t):
    """A triangular ramp on a 2 px period: one warp thread, lit and shadowed."""
    return abs((t % 2.0) - 1.0) * 2.0 - 1.0


def velvet(size=512):
    """Deep emerald velvet.

    Velvet is a pile, so it is lit in two directions at once: a fine grain from
    the noise and a broad sheen like a pile brushed across the surface. Three
    things make it read as cloth rather than as stone, and the first pass got
    all three wrong: the grain has to be FINE (a coarse lattice looks like
    hammered metal), the swing between light and shade has to be SMALL, and the
    colour has to stay SATURATED — lifting a dark green by mixing toward white
    turns it grey, so the light here is mixed toward a brighter green instead.

    Both noise lattices are wrapped, so the tile repeats without a seam.
    """
    import random
    rnd = random.Random(7)
    # The pile is a fine grain: nearly all of the texture is the two high
    # frequencies. A large cell here is what turned the first felt into
    # camouflage — the eye reads 8 macropixels across a 512 tile as blotches.
    n1 = value_noise(size, 16, 11)
    n2 = value_noise(size, 128, 29)
    n3 = value_noise(size, 288, 51)
    # saturated emerald, dark to bright; never mixed toward white
    dark = (0x0E / 255.0, 0x35 / 255.0, 0x28 / 255.0)
    mid = (0x17 / 255.0, 0x52 / 255.0, 0x3E / 255.0)
    lit = (0x27 / 255.0, 0x7A / 255.0, 0x5C / 255.0)
    hi = (0x3E / 255.0, 0x9B / 255.0, 0x77 / 255.0)
    img = Image.new("RGB", (size, size))
    px = img.load()
    tw = math.pi * 2.0
    for y in range(size):
        for x in range(size):
            u, v = x / float(size), y / float(size)
            # the brushed sheen: two soft diagonals that repeat on the tile
            s = (math.sin(tw * (u * 2 + v)) * .5 + .5) * .55 + \
                (math.sin(tw * (u - v * 2)) * .5 + .5) * .30
            grain = n2[y][x] * .5 + n3[y][x] * .5
            pile = n1[y][x]
            # the nap: a fine warp thread every couple of pixels, with the whole
            # wardrobe of threads drifting in and out of the light along x. This
            # is the cue the eye actually uses to call a green rectangle velvet
            # rather than moss — the noise alone reads as camouflage.
            warp = thread(x * .5 + hashf(y * 7 + 3) * 2.0)
            drift = math.sin(tw * u * 3 + hashf(y) * tw) * .5 + .5
            nap = warp * (0.060 + 0.130 * drift)
            k = s * .20 + pile * .22 + grain * .52 + nap
            if k < .5:
                t = k / .5
                r = dark[0] + (mid[0] - dark[0]) * t
                g = dark[1] + (mid[1] - dark[1]) * t
                b = dark[2] + (mid[2] - dark[2]) * t
            elif k < .82:
                t = (k - .5) / .32
                r = mid[0] + (lit[0] - mid[0]) * t
                g = mid[1] + (lit[1] - mid[1]) * t
                b = mid[2] + (lit[2] - mid[2]) * t
            else:
                t = (k - .82) / .18
                r = lit[0] + (hi[0] - lit[0]) * t
                g = lit[1] + (hi[1] - lit[1]) * t
                b = lit[2] + (hi[2] - lit[2]) * t
            px[x, y] = (int(r * 255), int(g * 255), int(b * 255))
    return img


# ------------------------------------------------------------------ driver

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", default=r"D:\shelem\backend\cmd\play\web\assets\game")
    ap.add_argument("--felt-only", action="store_true", help="repaint the velvet only")
    args = ap.parse_args()
    out = args.out
    os.makedirs(out, exist_ok=True)
    written = []

    def put(name, text):
        path = os.path.join(out, name)
        with open(path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        written.append(path)

    if not args.felt_only:
        for kind in ("plate", "panel", "plaque", "step", "oct"):
            put("%s-live.svg" % kind, frame(kind))
        put("sheet-live.svg", sheet())
        put("bar-live.svg", bar(False))
        put("barp-live.svg", bar(True))
        put("sq-live.svg", square(False))
        put("sqp-live.svg", square(True))
        put("pat-a-live.svg", pattern())
        put("pat-b-live.svg", weave())
        put("back-live.svg", card_back())

    felt = velvet(512)
    fpath = os.path.join(out, "felt-live.jpg")
    felt.save(fpath, "JPEG", quality=86, optimize=True)
    written.append(fpath)

    print("wrote %d files" % len(written))
    for p in written:
        print("  %-22s %7d bytes" % (os.path.basename(p), os.path.getsize(p)))


if __name__ == "__main__":
    main()
