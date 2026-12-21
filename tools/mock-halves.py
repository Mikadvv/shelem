"""Prepare the owner's mock for comparison: copy it into the workspace and cut it
into two readable halves at the app's own card width (460 px).

    python tools/mock-halves.py
"""
import shutil
from PIL import Image

SRC = (r"C:\Users\atiye\.dsh\attachments\v1\objects\e1"
       r"\e1d2f7227aa6f2ac961d323c6ece0db38b7bb5fe4b5ea79c6061be077866fa62")
FULL = r"D:\shelem\.psd-new\mock-profile.jpg"

shutil.copyfile(SRC, FULL)
im = Image.open(FULL).convert("RGB")
print("mock", im.size)

W = 460
scale = W / im.size[0]
H = int(round(im.size[1] * scale))
im = im.resize((W, H), Image.LANCZOS)
im.save(FULL, quality=92)
print("scaled", im.size)

CUT = 760  # in the original's pixels
cut = int(round(CUT * scale))
top = im.crop((0, 0, W, cut))
bot = im.crop((0, cut - 20, W, H))
top.save(r"D:\shelem\.psd-new\mock-top.jpg", quality=92)
bot.save(r"D:\shelem\.psd-new\mock-bot.jpg", quality=92)
print("top", top.size, "bot", bot.size)
