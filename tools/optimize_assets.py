"""Optimise the React-Native web artwork pack.

* finds every artwork file the RN app actually references (mobile-rn/src/**,
  server.ts) including the dynamically built card paths,
* converts those files to WebP (q90, method 6, lossless alpha) next to the
  originals (the PNG/JPG originals stay on disk for the legacy ?view=web app
  and for already-installed Android builds),
* downscales the handful of files that are far bigger than the largest size
  they are ever displayed at (avatars 1024 -> 512, league crests 563 -> 192,
  the 18 px balance coin 512 -> 128),
* rewrites the references in mobile-rn/src/** and server.ts to the .webp names
  (with --apply; without it only the conversion + report is done).

Run: python tools/optimize_assets.py [--apply] [--quality 90]
"""
from __future__ import annotations

import os
import re
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSET_DIR = os.path.join(ROOT, "public", "assets")
RN_SRC = os.path.join(ROOT, "mobile-rn", "src")
SERVER_TS = os.path.join(ROOT, "server.ts")

# longest side in px; files not listed keep their size
DOWNSCALE = {
    "av-1.jpg": 512,
    "av-2.jpg": 512,
    "av-3.jpg": 512,
    "av-me.jpg": 512,
    "brand/tjoker-coin.png": 128,
    "league-rookie-cut.png": 192,
    "league-silver-cut.png": 192,
    "league-gold-cut.png": 192,
    "league-platinum-cut.png": 192,
    "league-legend-cut.png": 192,
}

CARD_RE = re.compile(r"^cards/(spade|heart|diamond|club)-(a|2|3|4|5|6|7|8|9|10|j|q|k)\.png$")
IMG_EXT = (".png", ".jpg", ".jpeg", ".webp")


def walk_assets() -> dict[str, str]:
    out = {}
    for dp, _dn, fn in os.walk(ASSET_DIR):
        for f in fn:
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, ASSET_DIR).replace("\\", "/")
            out[rel] = p
    return out


def rn_sources() -> list[str]:
    files = []
    for dp, _dn, fn in os.walk(RN_SRC):
        for f in fn:
            if f.endswith((".ts", ".tsx", ".js", ".jsx", ".json")):
                files.append(os.path.join(dp, f))
    files.append(SERVER_TS)
    return files


def used_keys(assets: dict[str, str]) -> set[str]:
    blob = "\n".join(open(p, encoding="utf-8", errors="ignore").read() for p in rn_sources())
    used = set()
    for k in assets:
        if k == "asset-manifest.json":
            continue
        if "/" + k in blob:
            used.add(k)
        elif CARD_RE.match(k):
            used.add(k)
    # the two jokers are referenced through a variable in tables.ts
    for extra in ("cards/joker-red.png", "cards/joker-black.png"):
        if extra in assets:
            used.add(extra)
    return used


def psnr(a: Image.Image, b: Image.Image) -> float:
    x = np.asarray(a.convert("RGB"), dtype=np.float64)
    y = np.asarray(b.convert("RGB"), dtype=np.float64)
    mse = ((x - y) ** 2).mean()
    if mse <= 0:
        return 99.0
    return float(10.0 * np.log10(255.0 * 255.0 / mse))


def convert(rel: str, src: str, quality: int) -> tuple[str, int, int, float]:
    im = Image.open(src)
    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGBA" if "A" in im.getbands() or im.mode == "P" else "RGB")
    cap = DOWNSCALE.get(rel)
    if cap and max(im.size) > cap:
        scale = cap / float(max(im.size))
        size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
        im = im.resize(size, Image.LANCZOS)
    out_rel = os.path.splitext(rel)[0] + ".webp"
    out = os.path.join(ASSET_DIR, out_rel)
    im.save(out, "WEBP", quality=quality, method=6, alpha_quality=100)
    back = Image.open(out)
    return out_rel, os.path.getsize(src), os.path.getsize(out), psnr(im, back)


def rewrite_refs(converted: dict[str, str]) -> int:
    """converted: old rel key -> new rel key"""
    changed = 0
    files = rn_sources()
    for p in files:
        txt = open(p, encoding="utf-8", errors="ignore").read()
        orig = txt
        for old, new in converted.items():
            txt = txt.replace("/" + old, "/" + new)
        # dynamic card template + variable-built joker names (tables.ts)
        txt = txt.replace("/cards/${s}-${r}.png", "/cards/${s}-${r}.webp")
        txt = txt.replace("'joker-red.png'", "'joker-red.webp'")
        txt = txt.replace("'joker-black.png'", "'joker-black.webp'")
        # server default avatar template
        txt = txt.replace("/assets/av-${(s.seat % 3) + 1}.jpg", "/assets/av-${(s.seat % 3) + 1}.webp")
        if txt != orig:
            open(p, "w", encoding="utf-8", newline="").write(txt)
            changed += 1
            print("  refs updated:", os.path.relpath(p, ROOT))
    return changed


def main() -> None:
    apply = "--apply" in sys.argv
    quality = 90
    for i, a in enumerate(sys.argv):
        if a == "--quality" and i + 1 < len(sys.argv):
            quality = int(sys.argv[i + 1])

    assets = walk_assets()
    used = used_keys(assets)
    imgs = sorted(k for k in used if k.lower().endswith(IMG_EXT))
    print(f"RN-used files: {len(used)}  images: {len(imgs)}  quality: {quality}")

    total_old = total_new = 0
    converted: dict[str, str] = {}
    rows = []
    for rel in imgs:
        new_rel, old_b, new_b, p = convert(rel, assets[rel], quality)
        converted[rel] = new_rel
        total_old += old_b
        total_new += new_b
        rows.append((old_b, new_b, p, rel, new_rel))
    for old_b, new_b, p, rel, new_rel in sorted(rows, reverse=True):
        print(f"{old_b/1024:8.0f}K -> {new_b/1024:6.0f}K  {p:5.1f}dB  {rel}")
    print(f"TOTAL {total_old/1e6:.2f} MB -> {total_new/1e6:.2f} MB  ({len(rows)} files)")

    if apply:
        n = rewrite_refs(converted)
        print("files with rewritten refs:", n)


if __name__ == "__main__":
    main()
