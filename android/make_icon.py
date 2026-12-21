"""Generate the Shelem Live launcher icons (gold 'ش' on the app's dark green)."""
from PIL import Image, ImageDraw, ImageFont
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(ROOT, "..", "public", "assets", "fonts", "Vazirmatn-Bold.ttf")
if not os.path.exists(FONT):
    FONT = r"C:\Windows\Fonts\tahomabd.ttf"

SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
BG = (5, 28, 23)
GOLD = (212, 175, 55)
LIGHT = (248, 228, 156)


def render(size: int) -> Image.Image:
    ss = 4
    s = size * ss
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=BG)
    # gold ring
    pad = int(s * 0.08)
    d.ellipse([pad, pad, s - pad, s - pad], outline=GOLD, width=max(2, int(s * 0.045)))
    try:
        font = ImageFont.truetype(FONT, int(s * 0.52))
    except Exception:
        font = ImageFont.load_default()
    text = "ش"
    bbox = d.textbbox((0, 0), text, font=font)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((s - w) / 2 - bbox[0], (s - h) / 2 - bbox[1] - s * 0.01), text, font=font, fill=LIGHT)
    return im.resize((size, size), Image.LANCZOS)


for name, size in SIZES.items():
    out_dir = os.path.join(ROOT, "app", "src", "main", "res", f"mipmap-{name}")
    os.makedirs(out_dir, exist_ok=True)
    render(size).save(os.path.join(out_dir, "ic_launcher.png"))
print("icons written")
