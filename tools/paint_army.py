"""繪製傳統陸軍棋的棋盤。

草地、公路、鐵路、兵站與中央的山界由程式逐筆上色；行營的帳篷與大本營的房舍
取自專案擁有者提供的《棋盤美術概念圖》。陸海空全域的地圖另由 paint_board.py 繪製，用的是後來提供的棋盤圖。

用法：python3 -I paint_army.py <概念圖_02.png> <輸出資料夾>

尺寸以一列的高度為 1：每個位置寬 1.9、高 1，前線之間的山界也高 1，
因此整張圖是 9.5 × 13，與 js/ui/boards.js 的版面一致。地形轉半圈後位置相同，紅藍對調時共用同一張圖。
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

U = 130  # 一列的高度（像素）
W, H = round(9.5 * U), 13 * U
SS = 2  # 以兩倍尺寸作畫再縮小，筆觸邊緣才會平滑
rng = np.random.default_rng(20261228)
rnd = random.Random(20261228)
COLS, ROWS = 5, 12


def spot(c, r):
    """第 c 欄、第 r 列的中心；r 由上往下數。"""
    return (c + 0.5) * 1.9 * U, (r + 0.5 + (r > 5)) * U


def depth(r):
    return min(r, ROWS - 1 - r)


CAMP = {(c, r) for r in range(ROWS) for c in range(COLS) if (c in (1, 3) and depth(r) in (2, 4)) or (c == 2 and depth(r) == 3)}
BASE = {(c, r) for r in (0, ROWS - 1) for c in (1, 3)}


def fbm(base, octaves, gain=0.5):
    """分形雜訊，範圍約 0–1。"""
    out = np.zeros((H, W), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = base * 2**o + 1
        grid = Image.fromarray((rng.random((round(n * H / W), n)) * 255).astype(np.uint8))
        out += amp * np.asarray(grid.resize((W, H), Image.BICUBIC), np.float32) / 255
        total += amp
        amp *= gain
    return out / total


def ramp(t, stops):
    xs = [s[0] for s in stops]
    return np.stack([np.interp(t, xs, [s[1][k] for s in stops]) for k in range(3)], -1)


def shade(c, k, warm=0):
    return tuple(int(max(0, min(255, v * k + warm * (1 if i == 0 else -0.4 if i == 2 else 0.3)))) for i, v in enumerate(c))


# ── 草地 ────────────────────────────────────────────────
n1, n2, n3 = fbm(3, 5), fbm(13, 4), fbm(52, 2)
grass = ramp(n1 * 0.6 + n2 * 0.4 + (n3 - 0.5) * 0.16, [
    (0.22, (98, 131, 58)), (0.42, (122, 153, 67)), (0.58, (144, 171, 79)), (0.8, (172, 189, 101)),
])
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
# 山腳下的土色
ridge = np.exp(-(((yy / U - 6.5) / 0.62) ** 2) * 1.2)[..., None] * np.clip(0.75 + (n2 - 0.5)[..., None] * 1.6, 0, 1)
grass = grass * (1 - ridge * 0.72) + np.array([172, 156, 112], np.float32) * ridge * 0.72
base = Image.fromarray(np.clip(grass, 0, 255).astype(np.uint8))
src = np.asarray(base)
canvas = base.resize((W * SS, H * SS), Image.BICUBIC)
d = ImageDraw.Draw(canvas)
n = 62000
px, py = rng.integers(0, W, n), rng.integers(0, H, n)
for k in np.argsort(py):
    x, y = int(px[k]), int(py[k])
    length, a = rnd.uniform(3, 9) * SS, math.radians(rnd.uniform(-112, -58))
    dx, dy = math.cos(a) * length / 2, math.sin(a) * length / 2
    d.line([(x * SS - dx, y * SS - dy), (x * SS + dx, y * SS + dy)], fill=shade(src[y, x], 1 + rnd.uniform(-0.13, 0.13)), width=int(rnd.uniform(1, 2.4) * SS))


# ── 公路 ────────────────────────────────────────────────
def road(p, q):
    """略帶起伏的土路。"""
    (x0, y0), (x1, y1) = p, q
    length = math.hypot(x1 - x0, y1 - y0)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    steps = max(2, int(length / 9))
    sway = [rnd.gauss(0, 1.3) for _ in range(steps + 1)]
    pts = [(x0 + ux * length * k / steps - uy * sway[k], y0 + uy * length * k / steps + ux * sway[k]) for k in range(steps + 1)]
    line = [(x * SS, y * SS) for x, y in pts]
    d.line(line, fill=(112, 104, 62), width=22 * SS, joint='curve')
    d.line(line, fill=(201, 181, 131), width=17 * SS, joint='curve')
    for _ in range(int(length * 1.5)):
        t, v = rnd.uniform(0, length), rnd.gauss(0, 4.4)
        if abs(v) > 8:
            continue
        x, y = x0 + ux * t - uy * v, y0 + uy * t + ux * v
        r = rnd.uniform(0.7, 2.1) * SS
        d.ellipse([x * SS - r, y * SS - r * 0.8, x * SS + r, y * SS + r * 0.8], fill=shade((201, 181, 131), rnd.uniform(0.84, 1.12)))


def rails(a, b):
    """兩個相鄰位置之間是不是鐵路。"""
    (c0, r0), (c1, r1) = a, b
    if r0 == r1:
        return depth(r0) in (1, 5)
    if {r0, r1} == {5, 6}:
        return c0 in (0, 2, 4)
    return c0 in (0, 4) and depth(r0) > 0 and depth(r1) > 0


ways, tracks = [], []
for r in range(ROWS):
    for c in range(COLS):
        for dc, dr in ((1, 0), (0, 1), (1, 1), (-1, 1)):
            a, b = (c, r), (c + dc, r + dr)
            if not (0 <= b[0] < COLS and b[1] < ROWS):
                continue
            if {r, b[1]} == {5, 6} and (dc or c % 2):
                continue  # 山界
            if dc and dr and a not in CAMP and b not in CAMP:
                continue
            (tracks if rails(a, b) else ways).append((a, b))
for a, b in sorted(ways, key=lambda w: w[0][1]):
    road(spot(*a), spot(*b))


# ── 鐵路 ────────────────────────────────────────────────
GAUGE = 11


def rail(x0, y0, x1, y1):
    flat = y0 == y1
    length = abs(x1 - x0) if flat else abs(y1 - y0)

    def box(u0, v0, u1, v1):
        if flat:
            return [(x0 + u0) * SS, (y0 + v0) * SS, (x0 + u1) * SS, (y0 + v1) * SS]
        return [(x0 + v0) * SS, (y0 + u0) * SS, (x0 + v1) * SS, (y0 + u1) * SS]

    d.rectangle(box(-20, -22, length + 20, 22), fill=(148, 138, 118))
    for _ in range(int(length * 5)):
        u, v = rnd.uniform(-20, length + 20), rnd.gauss(0, 11)
        if abs(v) < 24:
            r = rnd.uniform(0.8, 1.9)
            d.ellipse(box(u - r, v - r, u + r, v + r), fill=shade((150, 140, 122), rnd.uniform(0.72, 1.24)))
    u = -14
    while u < length + 14:
        d.rectangle(box(u, -19, u + 6, 19), fill=shade((92, 72, 54), rnd.uniform(0.86, 1.16)))
        d.rectangle(box(u, -19, u + 1.6, 19), fill=(122, 98, 74))
        u += 12
    for v in (-GAUGE, GAUGE):
        d.rectangle(box(-20, v - 2.8, length + 20, v + 2.8), fill=(66, 70, 74))
        d.rectangle(box(-20, v - 1.7, length + 20, v + 0.8), fill=(218, 224, 224))


# ── 樹叢 ────────────────────────────────────────────────
blobs = []


def free(x, y):
    """不擋住兵站、公路與鐵路。"""
    if not (4 < x < W - 4 and 4 < y < H - 4) or abs(y / U - 6.5) < 0.62:
        return False
    for r in range(ROWS):
        for c in range(COLS):
            sx, sy = spot(c, r)
            if abs(x - sx) < 0.84 * U and abs(y - sy) < 0.56 * U:
                return False
    for a, b in ways + tracks:
        (x0, y0), (x1, y1) = spot(*a), spot(*b)
        t = max(0, min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)))
        if math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)) < 20:
            return False
    return True


for _ in range(5200):
    x, y = rnd.uniform(0, W), rnd.uniform(0, H)
    if not free(x, y) or n1[int(y), int(x)] > 0.62:
        continue
    tone = rnd.choice([(96, 134, 50), (108, 146, 54), (88, 124, 52), (124, 152, 56), (142, 156, 58)])
    for _ in range(rnd.randint(2, 5)):
        a, q = rnd.uniform(0, 6.283), 13 * math.sqrt(rnd.random())
        u, v = x + math.cos(a) * q, y + math.sin(a) * q * 0.62
        if free(u, v):
            blobs.append((v, u, rnd.uniform(4.5, 9.5), shade(tone, rnd.uniform(0.88, 1.12))))


def paint_blobs(items):
    global d
    items = sorted(items)
    dark = Image.new('L', canvas.size, 0)
    sd = ImageDraw.Draw(dark)
    for y, x, r, _ in items:
        sd.ellipse([(x - r + 3) * SS, (y - r * 0.5 + 4) * SS, (x + r + 4) * SS, (y + r + 4) * SS], fill=95)
    canvas.paste((44, 62, 30), (0, 0), dark.filter(ImageFilter.GaussianBlur(3)))
    d = ImageDraw.Draw(canvas)
    for y, x, r, tone in items:
        d.ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=shade(tone, 0.74))
        d.ellipse([(x - r * 0.92) * SS, (y - r * 0.98) * SS, (x + r * 0.72) * SS, (y + r * 0.6) * SS], fill=tone)
        d.ellipse([(x - r * 0.66) * SS, (y - r * 0.8) * SS, (x + r * 0.18) * SS, (y - r * 0.02) * SS], fill=shade(tone, 1.18, 6))


paint_blobs(blobs)

# ── 山界 ────────────────────────────────────────────────
ROCK = [(150, 138, 116), (140, 130, 112), (160, 146, 118), (132, 126, 110)]


def peak(cx, foot, width, height, tone):
    """一座山：受光面、背光面、岩紋與山頂的亮邊。"""
    lean = rnd.uniform(-0.12, 0.12) * width
    k = 7
    left = [(cx - width / 2 + (width / 2 + lean) * t + rnd.gauss(0, width * 0.016), foot - height * t ** 0.86 + rnd.gauss(0, height * 0.02)) for t in [i / k for i in range(k)]]
    right = [(cx + width / 2 - (width / 2 - lean) * t + rnd.gauss(0, width * 0.016), foot - height * t ** 0.86 + rnd.gauss(0, height * 0.02)) for t in [i / k for i in range(k)]]
    top = (cx + lean, foot - height)
    spine = [(cx + lean * t + rnd.gauss(0, width * 0.05) * (1 - t), foot - height * t) for t in [i / k for i in range(k)]]
    put = lambda pts: [(x * SS, y * SS) for x, y in pts]
    d.polygon(put([*left, top, *spine[::-1]]), fill=shade(tone, 1.1, 6))
    d.polygon(put([*right, top, *spine[::-1]]), fill=shade(tone, 0.66))
    for _ in range(int(width * 1.5)):  # 順著山勢的筆觸
        t = rnd.random() ** 0.8
        lit = rnd.random() < 0.52
        reach = (width / 2) * (1 - t ** 1.16)
        x = cx + lean * t + (-1 if lit else 1) * rnd.uniform(0.04, 0.96) * reach
        y = foot - height * t
        run = rnd.uniform(5, 15)
        slope = (-0.62 if lit else 0.62) * rnd.uniform(0.7, 1.2)
        c = shade(tone, rnd.uniform(0.98, 1.26) if lit else rnd.uniform(0.5, 0.78), 4 if lit else 0)
        y1 = min(foot, y + run * 0.8)
        d.line([(x * SS, y * SS), ((x + run * slope) * SS, y1 * SS)], fill=c, width=rnd.randint(2, 5))
    d.line(put([left[-1], top]), fill=shade(tone, 1.42, 6), width=4)
    # 山腳的草
    for _ in range(int(width * 0.5)):
        x = cx + rnd.uniform(-0.52, 0.52) * width
        r = rnd.uniform(2, 5)
        d.ellipse([(x - r) * SS, (foot - r * 0.7) * SS, (x + r) * SS, (foot + r * 0.7) * SS], fill=shade((118, 140, 62), rnd.uniform(0.8, 1.15)))


dark = Image.new('L', canvas.size, 0)
sd = ImageDraw.Draw(dark)
RANGES = [(1.62, 4.08), (5.42, 7.88)]  # A 與 C、C 與 E 之間
for x0, x1 in RANGES:
    sd.ellipse([x0 * U * SS, 6.66 * U * SS, (x1 * U + 16) * SS, 7.04 * U * SS], fill=150)
canvas.paste((58, 62, 36), (0, 0), dark.filter(ImageFilter.GaussianBlur(9)))
d = ImageDraw.Draw(canvas)
for x0, x1 in RANGES:
    span = x1 - x0
    back = [(x0 + span * f, 6.66, 0.84, 0.62) for f in (0.3, 0.44, 0.62, 0.72)]
    front = [(x0 + span * f, 6.96, w, h) for f, w, h in ((0.13, 0.62, 0.46), (0.31, 0.92, 0.82), (0.53, 1.04, 0.95), (0.73, 0.88, 0.76), (0.89, 0.58, 0.42))]
    for f, foot, w, h in [*back, *sorted(front, key=lambda p: -p[3])]:
        peak(f * U + rnd.uniform(-4, 4), foot * U, w * U, h * U, rnd.choice(ROCK))
pines = []
for x0, x1 in RANGES:
    for _ in range(46):
        pines.append((rnd.uniform(6.9, 7.03) * U, rnd.uniform(x0 + 0.05, x1 - 0.05) * U, rnd.uniform(4, 8), shade(rnd.choice([(96, 134, 50), (88, 124, 52), (112, 146, 56)]), rnd.uniform(0.85, 1.1))))
for x0, x1 in ((0, 0.42), (9.08, 9.5)):  # 兩側邊緣
    for _ in range(22):
        pines.append((rnd.uniform(6.05, 6.98) * U, rnd.uniform(x0, x1) * U, rnd.uniform(5, 9), shade(rnd.choice([(96, 134, 50), (88, 124, 52), (124, 152, 56)]), rnd.uniform(0.85, 1.1))))
paint_blobs(pines)

for a, b in tracks:
    if a[1] == b[1]:
        rail(*spot(*a), *spot(*b))
for a, b in tracks:
    if a[0] == b[0]:
        rail(*spot(*a), *spot(*b))


# ── 兵站 ────────────────────────────────────────────────
def pad(x, y, w, h, radius, tone, edge):
    """夯土的站台：陰影、邊石、台面。"""
    m = 24  # 四周留給陰影的空間
    size = (round((w + m * 2) * SS), round((h + m * 2) * SS))
    at = (round((x - w / 2 - m) * SS), round((y - h / 2 - m) * SS))

    def shape(inset, dx=0, dy=0):
        mask = Image.new('L', size, 0)
        box = [(m + inset + dx) * SS, (m + inset + dy) * SS, (m + w - inset + dx) * SS, (m + h - inset + dy) * SS]
        ImageDraw.Draw(mask).rounded_rectangle(box, max(2, radius - inset) * SS, fill=255)
        return mask

    canvas.paste((46, 48, 28), at, shape(0, 2, 4).filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(v * 0.62)))
    canvas.paste(edge, at, shape(0))
    top = Image.new('RGB', size, tone)
    td = ImageDraw.Draw(top)
    for _ in range(int(w * h / 8)):
        u, v = rnd.uniform(0, size[0]), rnd.uniform(0, size[1])
        r = rnd.uniform(0.7, 2.6) * SS
        td.ellipse([u - r * 1.5, v - r * 0.7, u + r * 1.5, v + r * 0.7], fill=shade(tone, rnd.uniform(0.92, 1.05)))
    td.line([((m + radius) * SS, (m + 5) * SS), ((m + w - radius) * SS, (m + 5) * SS)], fill=shade(tone, 1.16), width=2 * SS)
    canvas.paste(top, at, shape(3.5))


for r in range(ROWS):
    for c in range(COLS):
        x, y = spot(c, r)
        if (c, r) in CAMP:
            pad(x, y, 1.5 * U, 0.94 * U, 0.46 * U, (168, 178, 116), (88, 102, 50))
        elif (c, r) in BASE:
            pad(x, y, 1.5 * U, 0.92 * U, 12, (196, 176, 138), (104, 80, 54))
        else:
            pad(x, y, 1.4 * U, 0.76 * U, 10, (203, 191, 154), (112, 98, 66))

art = canvas.resize((W, H), Image.LANCZOS)

# ── 帳篷與房舍 ──────────────────────────────────────────
concept = Image.open(sys.argv[1]).convert('RGB')


def sprite(box, cols, rows):
    """剪下一塊插圖，並抹去壓在上面的細格線（cols、rows 為格線座標）：以線兩側的像素內插。"""
    a = np.asarray(concept.crop(box)).astype(np.float32).copy()
    for axis, lines in ((1, [c - box[0] for c in cols]), (0, [r - box[1] for r in rows])):
        view = a.swapaxes(0, axis)  # 寫回 view 就等於寫回 a
        for c in lines:
            p, q = view[c - 3].copy(), view[c + 4].copy()
            for k in range(c - 2, c + 4):
                t = (k - c + 3) / 7
                fixed = p * (1 - t) + q * t
                view[k] = np.where((fixed - view[k]).mean(-1, keepdims=True) > 3, fixed, view[k])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def stamp(s, x, y, width, edge):
    s = s.resize((round(width), round(s.height * width / s.width)), Image.LANCZOS)
    m = Image.new('L', (s.width * 2, s.height * 2), 0)
    e = edge * 2
    ImageDraw.Draw(m).rounded_rectangle([e, e, m.width - e, m.height - e], radius=min(m.size) * 0.36, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(edge * 0.9)).resize(s.size, Image.LANCZOS)
    art.paste(s, (round(x - s.width / 2), round(y - s.height / 2)), m)


TENTS = [
    sprite((86, 342, 214, 434), (103, 170), (387,)), sprite((810, 342, 938, 434), (865, 922), (387,)),
    sprite((88, 706, 216, 800), (103, 169), (735,)), sprite((806, 706, 936, 800), (849, 922), (735,)),
]
TOWNS = [
    sprite((86, 190, 266, 324), (103, 170, 232), (234, 314)), sprite((752, 192, 932, 326), (791, 865, 922), (234, 314)),
    sprite((88, 574, 268, 702), (103, 169, 231), (592, 667)), sprite((758, 568, 938, 702), (791, 865, 922), (592, 667)),
]
for k, (c, r) in enumerate(sorted(CAMP, key=lambda p: (p[1], p[0]))):
    x, y = spot(c, r)
    stamp(TENTS[k % 4], x, y - 3, 1.22 * U, 11)
for k, (c, r) in enumerate(sorted(BASE, key=lambda p: (p[1], p[0]))):
    x, y = spot(c, r)
    stamp(TOWNS[k], x, y - 2, 1.22 * U, 11)

# ── 收尾 ────────────────────────────────────────────────
a = np.asarray(art).astype(np.float32)
mean = a.mean(-1, keepdims=True)
light = 1.035 - 0.07 * ((xx / W + yy / H) / 2)
a = (mean + (a - mean) * 0.93) * light[..., None]  # 稍微壓低彩度，讓棋子浮在地圖之上
art = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
art.save(out / f'army-{W}.webp', quality=78, method=5)
half = art.resize((W * 3 // 5, H * 3 // 5), Image.LANCZOS)
half.save(out / f'army-{half.width}.webp', quality=80, method=5)
print([(p.name, p.stat().st_size // 1024) for p in sorted(out.glob('army-*'))])
