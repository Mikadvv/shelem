from PIL import Image

CAP = r"D:\shelem\docs\screens\lobby-430.png"
SHEET = r"D:\shelem\استایل جدید\Gemini_Generated_Image (8).png"
OUT = r"D:\shelem\.psd-new"

cap = Image.open(CAP).convert("RGB")
sheet = Image.open(SHEET)
bg = Image.new("RGBA", sheet.size, (24, 60, 52, 255))
sheet = Image.alpha_composite(bg, sheet).convert("RGB")

# the app's bottom row at device pixels (2x of a 430 wide stage), cropped around
# the row: baseline 908.1 -> device 1816.2
band = cap.crop((0, 1660, 860, 1864))
# the sheet's row: baseline 1302 sheet px, its own 2x of the same scale = 1.1376
k = 430 / 756 * 2
sb = sheet.crop((0, 1240, 756, 1344))
sb = sb.resize((round(756 * k), round(104 * k)), Image.LANCZOS)
canvas = Image.new("RGB", (max(band.width, sb.width), band.height + sb.height + 10), (255, 0, 255))
canvas.paste(sb, (0, 0))
canvas.paste(band, (0, sb.height + 10))
canvas.save(f"{OUT}\\row-zoom.png")
print("wrote", f"{OUT}\\row-zoom.png", canvas.size)

# the top band at device pixels
band = cap.crop((0, 0, 860, 240))
sb = sheet.crop((0, 0, 756, 200))
sb = sb.resize((round(756 * k), round(200 * k)), Image.LANCZOS)
canvas = Image.new("RGB", (max(band.width, sb.width), band.height + sb.height + 10), (255, 0, 255))
canvas.paste(sb, (0, 0))
canvas.paste(band, (0, sb.height + 10))
canvas.save(f"{OUT}\\topbar-zoom.png")
print("wrote", f"{OUT}\\topbar-zoom.png", canvas.size)
