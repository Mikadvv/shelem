"""Cut the league emblems out of their cream ground.

The five tier emblems (`backend/cmd/play/web/assets/league-*.png`) are drawn as
flat vector art on a cream square. On the dark boards a cream square behind an
emblem is a hole in the theme, so this script removes the ground and writes
`league-<key>-cut.png` next to it: a transparent emblem that stands on any board.

The ground is not a single colour (it carries a soft vignette), so it is not
keyed out by colour: the ground is whatever near-cream region *touches the
border*, found by a flood fill. That keeps cream-coloured parts *inside* the
emblem — a shield's face, a card's pip — while the rim of the emblem is
de-contaminated (the ground is taken back out of the half-covered pixels), so
there is no pale halo on a dark background.

    python tools/cut-league.py            # all tiers, in place
    python tools/cut-league.py -p 3       # 3 px of feather instead of 0.6
"""

from PIL import Image, ImageFilter
import numpy as np
import argparse
import glob
import os
from collections import deque

ASSETS = os.path.join("backend", "cmd", "play", "web", "assets")
NEAR = 26.0      # how close to the ground colour still counts as ground
RAMP = 12.0      # where the alpha ramp starts (fully transparent below)
RAMP_END = 46.0  # and where it is fully opaque


def ground_colour(a):
    """The median of the border ring, which is never part of an emblem."""
    ring = np.concatenate([
        a[0:3].reshape(-1, 3), a[-3:].reshape(-1, 3),
        a[:, 0:3].reshape(-1, 3), a[:, -3:].reshape(-1, 3),
    ])
    return np.median(ring, axis=0)


def outside_ground(near):
    """True where a near-ground pixel is connected to the border (4-neighbour)."""
    h, w = near.shape
    seen = np.zeros((h, w), dtype=bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not seen[y, x]:
                seen[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                dq.append((ny, nx))
    return seen


def cut(path, dest, feather):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    g = ground_colour(a)
    dist = np.sqrt(((a - g) ** 2).sum(axis=2))

    alpha = np.clip((dist - RAMP) / (RAMP_END - RAMP), 0.0, 1.0)
    alpha[outside_ground(dist < NEAR)] = 0.0

    # Un-composite: a half-covered pixel is the emblem blended with the ground.
    a3 = alpha[..., None]
    rgb = np.clip((a - g * (1.0 - a3)) / np.maximum(a3, 1e-3), 0, 255)
    img = Image.fromarray(np.dstack([rgb, alpha * 255.0]).astype(np.uint8), "RGBA")
    if feather > 0:
        img.putalpha(img.getchannel("A").filter(ImageFilter.GaussianBlur(feather)))

    box = img.getbbox()
    if box:
        img = img.crop(box)
    side = int(max(img.size) * 1.10)          # a little air, so a ring is not clipped
    pad = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    pad.paste(img, ((side - img.size[0]) // 2, (side - img.size[1]) // 2), img)
    pad.save(dest)
    return len([p for p in np.asarray(pad.getchannel("A")).ravel() if p > 8]) / float(side * side)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("-p", "--feather", type=float, default=0.6,
                    help="px of alpha feather on the cut edge (default 0.6)")
    ap.add_argument("-d", "--assets", default=ASSETS, help="asset directory")
    args = ap.parse_args()
    pattern = os.path.join(args.assets, "league-*.png")
    for path in sorted(glob.glob(pattern)):
        name = os.path.basename(path)
        if name.endswith("-cut.png"):
            continue
        dest = os.path.join(args.assets, name[:-4] + "-cut.png")
        coverage = cut(path, dest, args.feather)
        print("%-26s -> %-24s opaque %.1f%%" % (name, os.path.basename(dest), coverage * 100))


if __name__ == "__main__":
    main()
