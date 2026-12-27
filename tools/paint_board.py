"""繪製棋盤地圖。

地形（草地、沙灘、海面、鐵路、鐵橋）由程式逐筆上色；城市、兵站、行營、機場、錨點
取自專案擁有者提供的《棋盤美術概念圖》，去除格線後貼到規則書指定的座標。

用法：python3 -I paint_board.py <概念圖_01.png> <概念圖_02.png> <輸出資料夾>

地形先照規則書的方向（A 在左、17 在上）計算，再轉九十度成為上下對陣的地圖：
西岸在下、東岸在上。筆觸、陰影與設施插圖都在轉向之後才畫，所以維持正立。
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

CELL = 120
N = 17 * CELL
SS = 2  # 以兩倍尺寸作畫再縮小，筆觸邊緣才會平滑
M = N * SS
rng = np.random.default_rng(20261227)
rnd = random.Random(20261227)


def turn(x, y, size=N):
    """規則書方向上的點，換算到上下對陣的地圖。"""
    return y, size - x


def fbm(size, base, octaves, gain=0.5):
    """分形雜訊，範圍約 0–1。"""
    out = np.zeros((size, size), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = base * 2**o + 1
        grid = Image.fromarray((rng.random((n, n)) * 255).astype(np.uint8))
        out += amp * np.asarray(grid.resize((size, size), Image.BICUBIC), np.float32) / 255
        total += amp
        amp *= gain
    return out / total


def ramp(t, stops):
    t = np.clip(t, 0, 1)
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[1][k] for s in stops]) for k in range(3)], -1)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def cell_xy(name):
    c = ord(name[0]) - 65
    r = int(name[1:]) - 1
    return turn((c + 0.5) * CELL, (16 - r + 0.5) * CELL)


# ── 底色 ────────────────────────────────────────────────
half = N  # 底色以 1 倍計算，之後放大當筆觸取色來源
yy, xx = np.mgrid[0:half, 0:half].astype(np.float32)
wob = fbm(half, 14, 4)[:, 0]
wob2 = fbm(half, 14, 4)[:, 0]
westX = 6 * CELL - 4 + (wob - 0.5) * 58
eastX = 11 * CELL + 4 + (wob2 - 0.5) * 58
dWest = xx - westX[:, None]  # 正值為海
dEast = eastX[:, None] - xx
dist = np.minimum(dWest, dEast)
sea = dist > 0

n1 = fbm(half, 5, 5)
n2 = fbm(half, 22, 4)
n3 = fbm(half, 90, 2)

grass = ramp(n1 * 0.62 + n2 * 0.38 + (n3 - 0.5) * 0.16, [
    (0.22, (98, 131, 58)), (0.42, (124, 155, 68)), (0.58, (148, 175, 80)), (0.8, (178, 194, 104)),
])
sand = ramp(n2 * 0.6 + n3 * 0.4, [(0.25, (201, 178, 126)), (0.55, (222, 203, 152)), (0.8, (236, 221, 178))])
inland = -dist
sandEdge = 42 + (n2 - 0.5) * 74 + (n1 - 0.5) * 30
w = smooth(sandEdge + 12, sandEdge - 10, inland)[..., None]
land = grass * (1 - w) + sand * w
wet = smooth(16, 2, inland)[..., None]
land = land * (1 - wet * 0.22)

depth = np.clip(dist, 0, 330) / 300 + (n1 - 0.5) * 0.34 + (n2 - 0.5) * 0.12
water = ramp(depth, [
    (0.0, (122, 200, 196)), (0.13, (72, 167, 184)), (0.36, (38, 128, 164)), (0.68, (24, 98, 142)), (1.0, (20, 80, 124)),
])
img = np.where(sea[..., None], water, land)
rocky = n2
img, dist, sea, n1, n2 = (np.rot90(a) for a in (img, dist, sea, n1, n2))
baseColor = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
src = np.asarray(baseColor)

canvas = baseColor.resize((M, M), Image.BICUBIC)
d = ImageDraw.Draw(canvas)


def shade(c, k, warm=0):
    return tuple(int(max(0, min(255, v * k + warm * (1 if i == 0 else -0.4 if i == 2 else 0.3)))) for i, v in enumerate(c))


# ── 筆觸 ────────────────────────────────────────────────
def strokes(count, want_sea, length, width, angle, jitter):
    px = rng.integers(0, N, count)
    py = rng.integers(0, N, count)
    order = np.argsort(py)
    for x, y in zip(px[order], py[order]):
        if bool(sea[y, x]) != want_sea:
            continue
        c = src[y, x]
        L = rnd.uniform(*length) * SS
        a = math.radians(rnd.uniform(*angle))
        k = 1 + rnd.uniform(-jitter, jitter)
        dx, dy = math.cos(a) * L / 2, math.sin(a) * L / 2
        d.line([(x * SS - dx, y * SS - dy), (x * SS + dx, y * SS + dy)], fill=shade(c, k), width=int(rnd.uniform(*width) * SS))


strokes(52000, True, (9, 30), (1, 2.6), (-9, 9), 0.09)
strokes(76000, False, (3, 9), (1, 2.4), (-112, -58), 0.13)
# 波光
for _ in range(1500):
    x, y = rnd.randrange(N), rnd.randrange(N)
    if not sea[y, x]:
        continue
    c = src[y, x]
    L = rnd.uniform(6, 18) * SS
    d.arc([x * SS - L, y * SS - L * 0.28, x * SS + L, y * SS + L * 0.28], 200, 340, fill=shade(c, 1.24, 6), width=2)

# ── 浪花 ────────────────────────────────────────────────
foam = Image.new('L', (M, M), 0)
fd = ImageDraw.Draw(foam)
for edge, sgn in ((westX, 1), (eastX, -1)):
    for y in range(0, N, 3):
        x = edge[y]
        for _ in range(3):
            r = rnd.uniform(1.2, 4.2) * SS
            u, v = turn(x + rnd.gauss(1.5, 3.2) * sgn, y)
            fd.ellipse([u * SS - r, v * SS - r * 0.8, u * SS + r, v * SS + r * 0.8], fill=rnd.randint(150, 235))
        if math.sin(y / 23 + (1 if sgn > 0 else 4)) + rnd.uniform(-0.6, 0.6) > 0.1:
            r = rnd.uniform(0.8, 2.4) * SS
            u, v = turn(x + (15 + 5 * math.sin(y / 31)) * sgn, y)
            fd.ellipse([u * SS - r * 1.6, v * SS - r * 0.7, u * SS + r * 1.6, v * SS + r * 0.7], fill=rnd.randint(60, 130))
canvas.paste((240, 250, 246), (0, 0), foam.filter(ImageFilter.GaussianBlur(1.1)))
d = ImageDraw.Draw(canvas)

# ── 設施位置（樹叢要避開）──────────────────────────────
FACILITY = {
    'C13': 'cityN', 'D9': 'cityM', 'C5': 'cityS', 'E9': 'depot', 'B11': 'camp', 'B7': 'camp', 'A17': 'air', 'A1': 'air',
}
FACILITY.update({chr(65 + 16 - (ord(k[0]) - 65)) + k[1:]: v for k, v in list(FACILITY.items())})
busy = {turn(ord(k[0]) - 65, 17 - int(k[1:]), 16) for k in FACILITY}


# ── 灌木與樹叢 ──────────────────────────────────────────
blobs = []


def clump(cx, cy, n, spread):
    tone = rnd.choice([(96, 134, 50), (108, 146, 54), (88, 124, 52), (124, 152, 56), (142, 156, 58)])
    for _ in range(n):
        a, r = rnd.uniform(0, 6.283), spread * math.sqrt(rnd.random())
        blobs.append((cy + math.sin(a) * r * 0.62, cx + math.cos(a) * r, rnd.uniform(5, 10.5), shade(tone, rnd.uniform(0.88, 1.12))))


def okay(x, y, margin=0):
    if not (0 <= x < N and 0 <= y < N) or dist[int(y), int(x)] > -58:
        return False
    c, r = int(x // CELL), int(y // CELL)
    if c in (0, 16) and abs((x % CELL) - 60) < 34:
        return False
    if r in (0, 16) and abs((y % CELL) - 60) < 34:
        return False
    if (c, r) in busy and abs(x % CELL - 60) < 58 and abs(y % CELL - 60) < 54:
        return False
    return True


for _ in range(1500):
    c, r = rnd.randrange(18), rnd.randrange(18)
    x = c * CELL + rnd.gauss(0, 21)
    y = r * CELL + rnd.gauss(0, 18)
    if okay(x, y) and n1[int(min(N - 1, max(0, y))), int(min(N - 1, max(0, x)))] < 0.58:
        clump(x, y, rnd.randint(4, 10), rnd.uniform(9, 22))
blobs.sort()
shadow = Image.new('L', (M, M), 0)
sd = ImageDraw.Draw(shadow)
for y, x, r, tone in blobs:
    sd.ellipse([(x - r + 3) * SS, (y - r * 0.5 + 4) * SS, (x + r + 4) * SS, (y + r + 4) * SS], fill=95)
canvas.paste((44, 62, 30), (0, 0), shadow.filter(ImageFilter.GaussianBlur(3)))
d = ImageDraw.Draw(canvas)
for y, x, r, tone in blobs:
    d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=shade(tone, 0.74))
    d.ellipse([(x - r * 0.92) * SS, (y - r * 0.98) * SS, (x + r * 0.72) * SS, (y + r * 0.6) * SS], fill=tone)
    d.ellipse([(x - r * 0.66) * SS, (y - r * 0.8) * SS, (x + r * 0.18) * SS, (y - r * 0.02) * SS], fill=shade(tone, 1.18, 6))
    for _ in range(3):
        a = rnd.uniform(0, 6.283)
        px, py = x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6
        d.ellipse([(px - 1.3) * SS, (py - 1.3) * SS, (px + 1.3) * SS, (py + 1.3) * SS], fill=shade(tone, rnd.choice([0.82, 1.24])))

# ── 岸邊岩石 ────────────────────────────────────────────
for _ in range(210):
    y = rnd.randrange(150, N - 150)
    west = rnd.random() < 0.5
    if rocky[y, 40 if west else N - 40] < 0.44:
        continue
    x, y = turn((westX[y] - rnd.uniform(-3, 9)) if west else (eastX[y] + rnd.uniform(-3, 9)), y)
    r = rnd.uniform(4, 11)
    pts = []
    k = rnd.randint(6, 8)
    for i in range(k):
        a = 6.283 * i / k + rnd.uniform(-0.25, 0.25)
        q = r * rnd.uniform(0.78, 1.12)
        pts.append(((x + math.cos(a) * q) * SS, (y + math.sin(a) * q * 0.74) * SS))
    tone = rnd.choice([(150, 138, 116), (134, 128, 116), (164, 150, 122)])
    d.polygon([(px + 5, py + 7) for px, py in pts], fill=(70, 92, 84))
    d.polygon(pts, fill=shade(tone, 0.82))
    top = [(x * SS + (px - x * SS) * 0.72 - r * 0.24 * SS, y * SS + (py - y * SS) * 0.6 - r * 0.26 * SS) for px, py in pts]
    d.polygon(top, fill=shade(tone, 1.14))

# ── 跨海鐵橋 ────────────────────────────────────────────
canvas = canvas.transpose(Image.ROTATE_270)  # 鐵橋橫著畫比較單純，畫完再轉回來
for row in (0, 16):
    cy = (row + 0.5) * CELL
    x0, x1 = 6 * CELL - 34, 11 * CELL + 34
    sh = Image.new('L', (M, M), 0)
    ImageDraw.Draw(sh).rectangle([x0 * SS, (cy - 22) * SS, x1 * SS, (cy + 54) * SS], fill=120)
    canvas.paste((14, 52, 78), (0, 0), sh.filter(ImageFilter.GaussianBlur(9)))
    d = ImageDraw.Draw(canvas)
    for k in range(6):  # 橋墩
        px = 6 * CELL + k * CELL
        d.rectangle([(px - 15) * SS, (cy - 46) * SS, (px + 15) * SS, (cy + 52) * SS], fill=(112, 116, 112))
        d.rectangle([(px - 15) * SS, (cy - 46) * SS, (px - 5) * SS, (cy + 52) * SS], fill=(150, 152, 144))
        d.line([((px - 17) * SS, (cy + 52) * SS), ((px + 17) * SS, (cy + 52) * SS)], fill=(210, 232, 230), width=4)
    d.rectangle([x0 * SS, (cy - 34) * SS, x1 * SS, (cy + 34) * SS], fill=(118, 108, 92))
    x = x0
    while x < x1:  # 橋面板
        d.rectangle([x * SS, (cy - 34) * SS, (x + 6.4) * SS, (cy + 34) * SS], fill=shade((134, 122, 102), rnd.uniform(0.9, 1.08)))
        x += 7.5
    for sy in (-1, 1):  # 側面桁架
        a, b = cy + sy * 30, cy + sy * 41
        d.rectangle([x0 * SS, (min(a, b)) * SS, x1 * SS, max(a, b) * SS], fill=(70, 84, 92))
        x, up = x0, True
        while x < x1:
            d.line([(x * SS, (a if up else b) * SS), ((x + 15) * SS, (b if up else a) * SS)], fill=(158, 172, 178), width=4)
            x += 15
            up = not up
        for v in (a, b):
            d.line([(x0 * SS, v * SS), (x1 * SS, v * SS)], fill=(188, 200, 204), width=5)

canvas = canvas.transpose(Image.ROTATE_90)
d = ImageDraw.Draw(canvas)

# ── 鐵路 ────────────────────────────────────────────────
GAUGE = 11


def rail(x0, y0, x1, y1, bed=True):
    horizontal = y0 == y1
    L = abs(x1 - x0) if horizontal else abs(y1 - y0)

    def box(u0, v0, u1, v1):
        if horizontal:
            return [(x0 + u0) * SS, (y0 + v0) * SS, (x0 + u1) * SS, (y0 + v1) * SS]
        return [(x0 + v0) * SS, (y0 + u0) * SS, (x0 + v1) * SS, (y0 + u1) * SS]

    if bed:
        d.rectangle(box(-20, -21, L + 20, 21), fill=(148, 138, 118))
        for _ in range(int(L * 5)):
            u, v = rnd.uniform(-20, L + 20), rnd.gauss(0, 10.5)
            if abs(v) < 23:
                r = rnd.uniform(0.8, 1.9)
                d.ellipse(box(u - r, v - r, u + r, v + r), fill=shade((150, 140, 122), rnd.uniform(0.72, 1.24)))
    u = -14
    while u < L + 14:
        d.rectangle(box(u, -18, u + 6, 18), fill=shade((92, 72, 54), rnd.uniform(0.86, 1.16)))
        d.rectangle(box(u, -18, u + 1.6, 18), fill=(122, 98, 74))
        u += 12
    for v in (-GAUGE, GAUGE):
        d.rectangle(box(-20, v - 2.6, L + 20, v + 2.6), fill=(66, 70, 74))
        d.rectangle(box(-20, v - 1.6, L + 20, v + 0.7), fill=(214, 220, 220))


a0, a1 = 0.5 * CELL, 16.5 * CELL
b0, b1 = 6 * CELL - 34, 11 * CELL + 34  # 鐵橋的兩端
for k in (a0, a1):
    rail(a0, k, a1, k)
for k in (a0, a1):
    for u0, u1, bed in ((a0, b0, True), (b1, a1, True), (b0, b1, False)):
        rail(k, u0, k, u1, bed=bed)

art = canvas.resize((N, N), Image.LANCZOS)

# ── 設施插圖 ────────────────────────────────────────────
GRID = {
    1: ([170, 233, 296, 359, 423, 486, 550, 613, 676, 740, 803, 865], [103, 172, 241, 313, 388, 457, 526, 595, 667, 737, 809, 876]),
    2: ([121, 177, 232, 288, 343, 399, 455, 507, 567, 624, 678, 737, 792, 849, 903], [105, 173, 177, 234, 314, 387, 455, 525, 592, 667, 735, 801, 810, 877]),
}


def clean(path, which):
    """抹去概念圖上的細格線：以線兩側的像素內插。"""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32).copy()
    cols, rows = GRID[which]
    for axis, lines in ((1, cols), (0, rows)):
        for c in lines:
            lo, hi = c - 3, c + 3
            p = a.take(lo, axis=axis)
            q = a.take(hi, axis=axis)
            for k in range(lo + 1, hi):
                t = (k - lo) / (hi - lo)
                fixed = p * (1 - t) + q * t
                if axis == 1:
                    old = a[:, k]
                    dark = (fixed - old).mean(-1, keepdims=True) > 5
                    a[:, k] = np.where(dark, fixed, old)
                else:
                    old = a[k]
                    dark = (fixed - old).mean(-1, keepdims=True) > 5
                    a[k] = np.where(dark, fixed, old)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


art1, art2 = clean(sys.argv[1], 1), clean(sys.argv[2], 2)


def feather(w, h, edge, shape='round'):
    m = Image.new('L', (w * 2, h * 2), 0)
    md = ImageDraw.Draw(m)
    e = edge * 2
    if shape == 'round':
        md.rounded_rectangle([e, e, w * 2 - e, h * 2 - e], radius=min(w, h) * 0.62, fill=255)
    else:
        md.rectangle([e, e, w * 2 - e, h * 2 - e], fill=255)
    return m.filter(ImageFilter.GaussianBlur(edge * (0.9 if shape == 'round' else 0.12))).resize((w, h), Image.LANCZOS)


def stamp(image, box, name, width, dy=0, edge=11, shape='round', flip=False):
    s = image.crop(box)
    if flip:
        s = s.transpose(Image.FLIP_LEFT_RIGHT)
    k = width / s.width
    s = s.resize((round(s.width * k), round(s.height * k)), Image.LANCZOS)
    x, y = cell_xy(name)
    art.paste(s, (round(x - s.width / 2), round(y - s.height / 2 + dy)), feather(s.width, s.height, edge, shape))


stamp(art2, (78, 188, 272, 330), 'C13', 146, dy=-3)
stamp(art1, (80, 192, 272, 326), 'D9', 144, dy=-3)
stamp(art2, (78, 570, 276, 704), 'C5', 146, dy=-3)
stamp(art2, (742, 190, 938, 332), 'O13', 146, dy=-3)
stamp(art1, (750, 194, 942, 330), 'N9', 144, dy=-3)
stamp(art2, (752, 562, 948, 706), 'O5', 146, dy=-3)
stamp(art2, (74, 434, 240, 554), 'E9', 140, dy=-3)
stamp(art2, (790, 434, 956, 554), 'M9', 140, dy=-3)
stamp(art2, (82, 342, 214, 434), 'B11', 132, dy=-3)
stamp(art2, (810, 342, 942, 434), 'P11', 132, dy=-3)
stamp(art2, (80, 706, 224, 806), 'B7', 134, dy=-3)
stamp(art2, (798, 706, 942, 806), 'P7', 134, dy=-3)
# 飛機都朝向棋盤中央，因此依畫面上的角落取圖：左上、左下、右上、右下
for name, crop in zip(('Q17', 'A17', 'Q1', 'A1'), ((50, 47, 158, 125), (43, 841, 161, 923), (866, 47, 974, 125), (862, 841, 978, 923))):
    stamp(art2, crop, name, 116, edge=1, shape='rect')


def anchor(image, box, names, height):
    s = image.crop(box)
    k = height / s.height
    s = s.resize((round(s.width * k), round(s.height * k)), Image.LANCZOS)
    a = np.asarray(s).astype(np.float32)
    sat = a.max(-1) - a.min(-1)
    m = np.clip((74 - sat) / 34, 0, 1) * np.clip((a.mean(-1) - 74) / 30, 0, 1)
    mask = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    for name in names:
        x, y = cell_xy(name)
        px, py = round(x - s.width / 2), round(y - s.height / 2)
        dark = Image.new('RGB', s.size, (12, 52, 84))
        art.paste(dark, (px + 3, py + 4), mask.filter(ImageFilter.GaussianBlur(2.4)).point(lambda v: int(v * 0.6)))
        art.paste(s, (px, py), mask)


anchor(art2, (277, 453, 332, 518), ['G12', 'G6', 'K12', 'K6'], 84)

# ── 收尾 ────────────────────────────────────────────────
a = np.asarray(art).astype(np.float32)
light = 1.035 - 0.07 * ((xx + yy) / (2 * N))
mean = a.mean(-1, keepdims=True)
a = (mean + (a - mean) * 0.93) * light[..., None]  # 稍微壓低彩度，讓棋子浮在地圖之上
art = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
line = Image.new('L', (N, N), 0)
ld = ImageDraw.Draw(line)
for k in range(1, 17):
    ld.line([(k * CELL, 0), (k * CELL, N)], fill=66, width=2)
    ld.line([(0, k * CELL), (N, k * CELL)], fill=66, width=2)
art.paste((10, 40, 46), (0, 0), line)

out = Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
art.save(out / 'map-2040.webp', quality=78, method=5)
art.resize((1190, 1190), Image.LANCZOS).save(out / 'map-1190.webp', quality=80, method=5)
print([(p.name, p.stat().st_size // 1024) for p in out.glob('map-*')])
