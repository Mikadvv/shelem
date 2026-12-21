# -*- coding: utf-8 -*-
"""Measure the exact geometry of the bid (auction) sheet in the reference app shots."""
import os
from PIL import Image

D = "D:\\shelem\\docs\\screens\\reference"
img = Image.open(os.path.join(D, "03-auction-150.png")).convert("RGB")
W, H = img.size
print("size", W, H)
px = img.load()

def row_runs(y, x0, x1, step=1):
    """group consecutive x where colour differs strongly from the pixel at x0"""
    runs = []
    prev = None
    start = None
    for x in range(x0, x1, step):
        c = px[x, y]
        key = (c[0] // 24, c[1] // 24, c[2] // 24)
        if key != prev:
            if start is not None:
                runs.append((start, x - 1, prev))
            start = x
            prev = key
    runs.append((start, x1 - 1, prev))
    return [(a, b, tuple(v * 24 for v in k)) for a, b, k in runs if b - a >= 3]

print("\n--- horizontal scan y=200 (header band) ---")
for r in row_runs(200, 0, W):
    print(r)
print("\n--- horizontal scan y=700 (body) ---")
for r in row_runs(700, 0, W):
    print(r)
print("\n--- horizontal scan y=1780 (stepper row) ---")
for r in row_runs(1780, 0, W):
    print(r)
print("\n--- horizontal scan y=2270 (buttons row) ---")
for r in row_runs(2270, 0, W):
    print(r)

def col_runs(x, y0, y1):
    runs = []
    prev = None
    start = None
    for y in range(y0, y1):
        c = px[x, y]
        key = (c[0] // 24, c[1] // 24, c[2] // 24)
        if key != prev:
            if start is not None:
                runs.append((start, y - 1, prev))
            start = y
            prev = key
    runs.append((start, y1 - 1, prev))
    return [(a, b, tuple(v * 24 for v in k)) for a, b, k in runs if b - a >= 3]

print("\n--- vertical scan x=540 (centre) y 0..2400 ---")
for r in col_runs(540, 0, H):
    print(r)
print("\n--- vertical scan x=90 (left edge inside sheet) ---")
for r in col_runs(90, 600, 2400):
    print(r)

# exact pixel colours of key spots
def sample(name, x, y):
    print(f"{name}: ({x},{y}) = {px[x,y]}")

print()
sample("header text", 700, 110)
sample("header band bg", 200, 180)
sample("body bg", 200, 620)
sample("body bg2", 950, 1000)
sample("disc bg", 230, 1790)
sample("amber circle", 420, 1790)
sample("cartouche inside", 600, 1790)
sample("green circle", 1040, 1790)
sample("green circle2", 1055, 1795)
sample("shlem disc", 890, 1790)
sample("gold pill", 300, 2280)
sample("gold pill text", 430, 2280)
sample("green pill", 900, 2280)
