import numpy as np
from PIL import Image

SHOT = r"D:\shelem\.psd-new\shot-bid.png"
HEAD = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-head.png"
BODY = r"D:\shelem\backend\cmd\play\web\assets\ui-t\bid-body.png"
SX, SY, SW, SH, K = 14.55, 308.94, 400.92, 314.13, 2.0

app = np.asarray(Image.open(SHOT).convert("RGB"), dtype=np.float32)
print("app", app.shape)

def render(dx=0, dy=0):
    c = np.zeros_like(app) + 60
    h = Image.open(HEAD).convert("RGB").resize((int(round(SW*K)), int(round(.17115*SH*K))), Image.LANCZOS)
    b = Image.open(BODY).convert("RGB").resize((int(round(.9921*SW*K)), int(round(.83010*SH*K))), Image.LANCZOS)
    ha = np.asarray(h, dtype=np.float32); ba = np.asarray(b, dtype=np.float32)
    x, y = int(round(SX*K))+dx, int(round(SY*K))+dy
    c[y:y+ha.shape[0], x:x+ha.shape[1]] = ha
    x2, y2 = int(round((SX+.0040*SW)*K))+dx, int(round((SY+.16988*SH)*K))+dy
    c[y2:y2+ba.shape[0], x2:x2+ba.shape[1]] = ba
    return c

# search for the best offset over the head band + paragraph (no live text there)
band = (slice(620, 820), slice(40, 820))
best = None
for dy in range(-6, 7):
    for dx in range(-6, 7):
        c = render(dx, dy)
        v = np.abs(app[band] - c[band]).mean()
        if best is None or v < best[0]:
            best = (v, dx, dy)
print("best alignment: mean abs diff %.2f at dx=%d dy=%d" % best)

c = render(best[1], best[2])
d = np.abs(app - c).max(axis=2)
print("with that offset: mean %.2f px>40 %d px>90 %d" % (d.mean(), int((d>40).sum()), int((d>90).sum())))

print("\nsample points (device px): app | canvas")
for (x, y) in [(100, 650), (400, 650), (200, 800), (400, 800), (200, 1000), (620, 1000), (120, 1050), (700, 1200)]:
    print("  (%3d,%4d)  %s | %s" % (x, y, app[y, x].astype(int), c[y, x].astype(int)))
