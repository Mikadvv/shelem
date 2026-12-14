import os, glob
from PIL import Image

root = r"C:\Users\atiye\.dsh\attachments"
rows = []
for p in glob.glob(os.path.join(root, "**", "*"), recursive=True):
    if not os.path.isfile(p):
        continue
    try:
        st = os.stat(p)
    except OSError:
        continue
    rows.append((st.st_mtime, st.st_size, p))
rows.sort(reverse=True)
print("total", len(rows))
for mt, sz, p in rows[:60]:
    dims = ""
    try:
        with Image.open(p) as im:
            dims = f"{im.size[0]}x{im.size[1]} {im.format}"
    except Exception as e:
        dims = f"ERR {e.__class__.__name__}"
    import time
    print(time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(mt)), f"{sz:>10}", dims, p)
