from PIL import Image

im = Image.open(r"D:\shelem\استایل جدید\Gemini_Generated_Image (10).png").convert("RGB")
W, H = im.size
print("size", W, H)
for pt in [(2, 2), (750, 2), (2, 1340), (750, 1340), (2, 700), (750, 700), (380, 1340), (150, 400), (600, 1200), (20, 900)]:
    print(pt, im.getpixel(pt))

# the gold dash marks inside the banner: scan y 0..172, x 225..756 for "gold"
gold = []
for y in range(0, 172):
    for x in range(225, 756):
        r, g, b = im.getpixel((x, y))
        if r > 150 and g > 110 and b < 110 and r - b > 60:
            gold.append((x, y))
if gold:
    xs = [p[0] for p in gold]
    ys = [p[1] for p in gold]
    print("gold bbox in banner", min(xs), min(ys), max(xs), max(ys), "n", len(gold))
    # cluster by x gaps
    xs2 = sorted(set(xs))
    clusters = []
    start = xs2[0]
    prev = xs2[0]
    for x in xs2[1:]:
        if x - prev > 6:
            clusters.append((start, prev))
            start = x
        prev = x
    clusters.append((start, prev))
    print("x clusters", clusters)
    for a, b in clusters:
        cys = [p[1] for p in gold if a <= p[0] <= b]
        print("  ", a, b, "y", min(cys), max(cys))

# where does the navy banner's top-tier gold underline sit / where is the navy region
def navy(x, y):
    r, g, b = im.getpixel((x, y))
    return b > 55 and b - r > 18 and b - g > 8

rows = [y for y in range(0, 200) if navy(600, y)]
print("navy rows at x=600:", rows[:5], "...", rows[-5:] if rows else None)
cols = [x for x in range(200, 756) if navy(x, 60)]
print("navy cols at y=60:", cols[:3], cols[-3:] if cols else None)
cols2 = [x for x in range(200, 756) if navy(x, 140)]
print("navy cols at y=140:", cols2[:3], cols2[-3:] if cols2 else None)
