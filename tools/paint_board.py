"""繪製陸海空全域的棋盤地圖。

樣式與素材都取自專案擁有者提供的棋盤圖（俯視那一張，A 在左、17 在上）：草地、海面、沙灘、
樹林、山岳、城市、兵站、行營、機場、港口與鐵軌都是從圖上取下來的，再依規則的座標重新擺放。

原圖左右對陣，遊戲裡是上下對陣。因此地面與海岸轉九十度（西岸在下、東岸在上、第 17 列在左），
建築與樹木則逐一剪下、維持正立。與原圖不同的兩處，依目前的規則繪製：
中路城市在 D9、N9；第 1、17 列另有鐵路與跨海鐵橋，與 A、Q 兩欄連成一圈。
航線與座標不畫在圖上，由 js/ui/board-view.js 疊上去，才能隨局面變化。

外框的皮革與桌面的木紋也由兩張原圖拼成小塊，由 css/board.css、css/match.css 鋪滿。

用法：python3 -I tools/paint_board.py <棋盤俯視圖.png> <棋盤透視圖.png> <輸出資料夾>
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

P = 64  # 取材時每格的像素
Z = 120 / P  # 成品放大的倍數
CELL = 120
N = 17 * CELL
Q = 17 * P
rng = np.random.default_rng(20261228)
rnd = random.Random(20261228)

# 原圖格線的位置（第一條與最後一條是外框）
XS = [66, 138, 212, 277, 345, 411, 481, 543, 605, 663, 727, 789, 858, 923, 985, 1047, 1117, 1191]
YS = [47, 123, 187, 251, 313, 377, 440, 502, 567, 631, 695, 759, 820, 883, 945, 1007, 1068, 1150]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    """單一通道的高斯模糊，數值 0–1。"""
    return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def fbm(size, base, octaves, gain=0.5):
    out, amp, total = np.zeros((size, size), np.float32), 1.0, 0.0
    for o in range(octaves):
        n = base * 2**o + 1
        grid = Image.fromarray((rng.random((n, n)) * 255).astype(np.uint8))
        out += amp * np.asarray(grid.resize((size, size), Image.BICUBIC), np.float32) / 255
        total += amp
        amp *= gain
    return out / total


# ── 取材：抹去格線，並把每一格拉成同樣大小 ─────────────────
def along(a, n=11):
    """沿著格線的方向取平均。"""
    k = np.ones(n, np.float32) / n
    pad = np.pad(a, ((n // 2, n // 2), (0, 0)), mode='edge')
    return np.stack([np.convolve(pad[:, i], k, 'valid') for i in range(a.shape[1])], -1)


def unline(a):
    """線本身以兩側內插；兩旁因銳化而變暗的像素，參照更外側的亮度補回來。"""
    for axis, lines in ((1, XS), (0, YS)):
        A = a if axis else a.transpose(1, 0, 2)
        for c in lines[1:-1]:
            g = A.min(-1)
            base = (g[:, c - 8] + g[:, c + 8]) / 2
            on = [k for k in range(-4, 6) if np.median(g[:, c + k] - base) > 14]
            lo, hi = min(on) - 1, max(on) + 1
            left, right = along((A[:, c - 8] + A[:, c - 7]) / 2), along((A[:, c + 8] + A[:, c + 9]) / 2)
            for k in [*range(-6, lo + 1), *range(hi, 8)]:
                want = left + (right - left) * smooth(-7, 8, k)
                A[:, c + k] += np.clip(want - along(A[:, c + k]), 0, 60)
            p, q = A[:, c + lo].copy(), A[:, c + hi].copy()
            for k in range(lo + 1, hi):
                t = (k - lo) / (hi - lo)
                A[:, c + k] = p * (1 - t) + q * t
    return np.clip(a, 0, 255)


def even(im):
    """原圖每格大小略有不同，逐段拉成一致。"""
    wide = Image.new('RGB', (Q, im.height))
    for k in range(17):
        wide.paste(im.crop((XS[k], 0, XS[k + 1], im.height)).resize((P, im.height), Image.LANCZOS), (k * P, 0))
    out = Image.new('RGB', (Q, Q))
    for k in range(17):
        out.paste(wide.crop((0, YS[k], Q, YS[k + 1])).resize((Q, P), Image.LANCZOS), (0, k * P))
    return out


raw = Image.fromarray(unline(np.asarray(Image.open(sys.argv[1]).convert('RGB'), np.float32).copy()).astype(np.uint8))
flat = np.asarray(even(raw), np.float32)


# ── 拼貼：從乾淨的小塊長出一整片草地或海面 ────────────────
def windows(bad, box, size, limit=0.02):
    """box 範圍內幾乎沒有雜物的方塊，回傳左上角座標。"""
    x0, y0, x1, y1 = box
    s = np.pad(bad.astype(np.float32), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    out = []
    for y in range(y0, y1 - size, 2):
        for x in range(x0, x1 - size, 2):
            if s[y + size, x + size] - s[y, x + size] - s[y + size, x] + s[y, x] <= limit * size * size:
                out.append((x, y))
    return out


def seam(cost):
    """由上而下差異最小的一條縫。"""
    c = cost.copy()
    for y in range(1, len(c)):
        up = np.pad(c[y - 1], 1, constant_values=1e9)
        c[y] += np.minimum(np.minimum(up[:-2], up[1:-1]), up[2:])
    path = [int(np.argmin(c[-1]))]
    for y in range(len(c) - 2, -1, -1):
        x = path[-1]
        lo = max(0, x - 1)
        path.append(lo + int(np.argmin(c[y, lo:x + 2])))
    return path[::-1]


def quilt(src, spots, size, over, H, W):
    step = size - over
    out = np.zeros((H + size, W + size, 3), np.float32)
    for y in range(0, H, step):
        for x in range(0, W, step):
            best, err = None, 1e18
            for sx, sy in rnd.sample(spots, min(40, len(spots))):
                b = src[sy:sy + size, sx:sx + size]
                e = 0.0
                if x:
                    e += float(((b[:, :over] - out[y:y + size, x:x + over]) ** 2).mean())
                if y:
                    e += float(((b[:over] - out[y:y + over, x:x + size]) ** 2).mean())
                if e < err:
                    best, err = b, e
            m = np.ones((size, size), np.float32)
            if x:
                for k, s in enumerate(seam(((best[:, :over] - out[y:y + size, x:x + over]) ** 2).sum(-1))):
                    m[k, :over] = np.minimum(m[k, :over], np.clip(np.arange(over) - s + 1, 0, 2) / 2)
            if y:
                for k, s in enumerate(seam(((best[:over] - out[y:y + over, x:x + size]) ** 2).sum(-1).T)):
                    m[:over, k] = np.minimum(m[:over, k], np.clip(np.arange(over) - s + 1, 0, 2) / 2)
            part = out[y:y + size, x:x + size]
            part[:] = part * (1 - m[..., None]) + best * m[..., None]
    return out[:H, :W]


R, G, B = flat[..., 0], flat[..., 1], flat[..., 2]
lum = flat.mean(-1)
yy, xx = np.mgrid[0:Q, 0:Q].astype(np.float32)
seams = (np.minimum(xx % P, P - xx % P) < 6) | (np.minimum(yy % P, P - yy % P) < 6)  # 格線的殘影，不拿來拼貼
notgrass = ~((G > B + 40) & (R > G * 0.70) & (R < G * 1.14) & (lum > 58) & (lum < 156)) | seams
land = [w for box in ((0, 0, 380, Q), (720, 0, Q, Q)) for w in windows(notgrass, box, 40)]
grass = quilt(flat, land, 40, 12, Q, Q)

mid = 8.5 * P
route = np.minimum(np.abs(xx - mid), np.minimum(np.abs(xx - yy), np.abs(xx + yy - Q)) / math.sqrt(2))
ports = np.zeros((Q, Q), bool)
for row in (5.4, 11.65):  # 港口、吊車與軍艦佔去的海面（第 12、6 列附近）
    ports |= (np.abs(yy - row * P) < 1.1 * P) & (np.minimum(np.abs(xx - 6.75 * P), np.abs(xx - 10.25 * P)) < 1.32 * P)
bluish = (B > R + 25) & (B > 70)
notsea = ~bluish | (route < 17) | ports
wave = flat.copy()
for x in range(5 * P, 12 * P):  # 先扣掉隨離岸距離改變的水色，只留下波紋
    ok = ~notsea[:, x]
    if ok.sum() > 40:
        wave[:, x] -= np.median(flat[ok, x], 0)
ripple = quilt(wave, windows(notsea | seams, (7 * P, 0, 10 * P, Q), 44), 44, 12, Q, Q)

# ── 海岸線：直接沿用原圖的彎曲，被港口或岩石擋住的地方內插 ─
prof = {}


def shoreline(side):
    """每一列浪花邊緣的位置（格內座標）；side 為 1 是西岸、−1 是東岸。"""
    pos = np.full(Q, np.nan)
    for y in range(Q):
        line = bluish[y] if side > 0 else bluish[y, ::-1]
        run = np.convolve(line[5 * P + 12:7 * P], np.ones(5), 'valid') >= 5
        if run.any() and not (ports[y].any() or route[y, 5 * P:7 * P].min() < 20 or route[y, 10 * P:12 * P].min() < 20):
            pos[y] = 5 * P + 12 + int(np.argmax(run))

    def middle(n):
        near = [pos[max(0, y - n):y + n + 1] for y in range(Q)]
        return np.array([np.nanmedian(v) if (~np.isnan(v)).sum() > n * 0.7 else np.nan for v in near])

    pos[np.abs(pos - middle(44)) > 17] = np.nan  # 離岸的礁石不算海岸
    med = middle(9)
    ok = ~np.isnan(med)
    line = np.interp(np.arange(Q), np.flatnonzero(ok), med[ok])
    gap = ~ok
    line += gap * 5 * np.sin(np.arange(Q) / 9)
    k = np.exp(-np.linspace(-2, 2, 9) ** 2)
    return np.convolve(np.pad(line, 4, mode='edge'), k / k.sum(), 'valid')


west, east = shoreline(1), Q - 1 - shoreline(-1)
dist = np.minimum(xx - west[:, None], east[:, None] - xx)  # 正值為海，負值為陸，單位為像素
clear = ~(ports | (route < 17))
for d in range(-46, 170):
    m = clear & (dist >= d) & (dist < d + 1)
    prof[d] = np.median(flat[m], 0) if m.sum() > 60 else prof[d - 1]
keys = np.arange(-46, 170)
table = np.stack([prof[d] for d in keys])
table = np.stack([np.convolve(np.pad(table[:, k], 2, mode='edge'), np.ones(5) / 5, 'valid') for k in range(3)], -1)
base = np.stack([np.interp(dist, keys + 0.5, table[:, k]) for k in range(3)], -1)
detail = grass - np.asarray(Image.fromarray(grass.astype(np.uint8)).filter(ImageFilter.GaussianBlur(6)), np.float32)
shoreNoise = fbm(Q, 60, 2)
foamy = smooth(9, 0, np.abs(dist - 1 - (shoreNoise - 0.5) * 9))
made = np.where((dist > 0)[..., None], base + ripple * smooth(0, 30, dist)[..., None], base + detail * 0.55)
made += foamy[..., None] * np.array([80, 42, 40]) * (shoreNoise[..., None] > 0.42)

# 海岸一帶盡量用原圖的像素；被建築、航線、樹叢擋住的地方才用補出來的
shade = (lum < 98) & (dist < 4) | ((dist < -3) & (B > 95) & (lum < 175))
hole = ports | (route < 17) | (blur(shade.astype(np.float32), 3) > 0.08)
keep = 1 - blur(hole.astype(np.float32), 3.2)
keep = np.clip(keep * 1.6 - 0.6, 0, 1)
strand = flat * keep[..., None] + made * (1 - keep[..., None])
inland = smooth(-24, -38, dist + (fbm(Q, 34, 2) - 0.5) * 16)[..., None]
ground = strand * (1 - inland) + grass * inland
ground = np.rot90(np.clip(ground, 0, 255)).astype(np.uint8)
dist = np.rot90(dist)

art = Image.fromarray(ground).resize((N, N), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2.4, 70, 2))
tone = fbm(N, 7, 3)[..., None]
grain = np.asarray(Image.fromarray((rng.random((N, N)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7)), np.float32)[..., None] / 255 - 0.5
art = Image.fromarray(np.clip(np.asarray(art, np.float32) * (0.76 + 0.32 * tone) + grain * 8, 0, 255).astype(np.uint8))


# ── 剪下與擺放 ─────────────────────────────────────────
def spot(name):
    """格子中央在成品上的位置；欄列可以帶小數，例如 ('E', 15.6)。"""
    col, row = (name[0], float(name[1:])) if isinstance(name, str) else name
    return (17 - row + 0.5) * CELL, (16 - (ord(col) - 65) + 0.5) * CELL


def cut(poly, feather=1.0, grow=0):
    """沿多邊形剪下一塊。座標是原圖的像素。"""
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    pad = math.ceil(feather * 2 + grow) + 1
    x0, y0, x1, y1 = min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad
    m = Image.new('L', ((x1 - x0) * 4, (y1 - y0) * 4), 0)
    ImageDraw.Draw(m).polygon([((x - x0) * 4, (y - y0) * 4) for x, y in poly], fill=255)
    m = m.resize((x1 - x0, y1 - y0), Image.LANCZOS).filter(ImageFilter.GaussianBlur(feather))
    return raw.crop((x0, y0, x1, y1)), m


def ellipse(x0, y0, x1, y1, feather=4):
    turn = [math.tau * i / 28 for i in range(28)]
    return cut([(round((x0 + x1 + math.cos(a) * (x1 - x0)) / 2), round((y0 + y1 + math.sin(a) * (y1 - y0)) / 2)) for a in turn], feather)


def canopy():
    """樹叢的範圍：依明暗判斷，格線附近的殘影以兩側內插。"""
    d = blur(np.clip((94 - np.asarray(raw, np.float32).mean(-1)) / 34, 0, 1), 1.6)
    for axis, lines in ((1, XS), (0, YS)):
        A = d if axis else d.T
        for c in lines[1:-1]:
            for k in range(-6, 8):
                A[:, c + k] = np.minimum(A[:, c + k], np.maximum(A[:, c - 8], A[:, c + 9]))
    return np.clip((blur(d, 1) - 0.30) / 0.28, 0, 1)


shadeOf = canopy()


def trees(x0, y0, x1, y1):
    """樹叢：依明暗去背，邊緣自然不規則。"""
    m = shadeOf[y0:y1, x0:x1]
    h, w = m.shape
    e = np.minimum(np.minimum(np.arange(w), np.arange(w)[::-1])[None], np.minimum(np.arange(h), np.arange(h)[::-1])[:, None])
    return raw.crop((x0, y0, x1, y1)), Image.fromarray((m * np.clip(e / 4, 0, 1) * 255).astype(np.uint8))


def flip(piece):
    return tuple(p.transpose(Image.FLIP_LEFT_RIGHT) for p in piece)


stage = []  # (底部高度, 圖, 遮罩, 左, 上)：由遠到近依序貼上


def place(piece, at, size=1.0, dx=0.0, dy=0.0, order=0.0):
    """把一塊素材放到某一格；size 為 1 時與原圖一樣大，dx、dy 以格為單位。"""
    im, m = piece
    w, h = round(im.width * Z * size), round(im.height * Z * size)
    x, y = spot(at)
    x, y = x + dx * CELL, y + dy * CELL
    im = im.resize((w, h), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6, 60, 2))
    stage.append((y + h / 2 + order * CELL, im, m.resize((w, h), Image.BICUBIC), round(x - w / 2), round(y - h / 2)))


def shift(poly, dx, dy):
    return [(x + dx, y + dy) for x, y in poly]


# ── 道路與田地 ─────────────────────────────────────────
def road(points):
    pts = [spot(p) for p in points]
    ends = [pts[0], *pts, pts[-1]]
    path = []
    for a, b, c, d in zip(ends, ends[1:], ends[2:], ends[3:]):  # Catmull-Rom 曲線
        for k in range(24):
            t = k / 24
            path.append(tuple(0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t**3) for i in (0, 1)))
    m = Image.new('L', (N, N), 0)
    md = ImageDraw.Draw(m)
    for x, y in path:
        r = 7.5 + rnd.uniform(-1.2, 1.2)
        md.ellipse([x - r, y - r, x + r, y + r], fill=255)
    edge = m.filter(ImageFilter.GaussianBlur(4))
    art.paste((112, 104, 40), (0, 2), edge.point(lambda v: int(v * 0.55)))
    a = np.asarray(m.filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255
    art.paste(sandy, (0, 0), Image.fromarray((np.clip(a * 1.1 - 0.05 + (grain[..., 0] * 0.35) * (a > 0.05), 0, 0.94) * 255).astype(np.uint8)))


sandy = Image.fromarray(np.clip(np.array([224, 194, 134]) + grain * 60 + (tone - 0.5) * 30, 0, 255).astype(np.uint8))
road([('C', 13), ('B', 12.2), ('C', 11), ('C', 10), ('D', 9)])
road([('D', 9), ('C', 8), ('B', 7.6), ('C', 6.2), ('C', 5)])
road([('C', 5), ('B', 4.2), ('C', 3.2)])
road([('O', 13), ('N', 12), ('N', 11.2), ('O', 10.2), ('N', 9)])
road([('N', 11.2), ('M', 10.8), ('M', 9.8), ('M', 9)])
road([('N', 9), ('O', 7.9), ('N', 7), ('O', 6.1), ('O', 5)])
road([('O', 5), ('P', 4.2), ('O', 3.1)])
road([('N', 16), ('M', 15.3), ('M', 14.8)])

field = [cut([(310, 420), (335, 412), (356, 412), (371, 424), (360, 436), (318, 438)], 2.5),
         cut([(926, 727), (947, 712), (970, 727), (972, 740), (955, 754), (930, 742)], 2.5)]
place(field[0], 'E10.7', 1.15, order=-9)
place(field[1], 'M7.7', 1.1, order=-9)
place(flip(field[0]), 'M12.9', 1.0, order=-9)

pond = [ellipse(155, 206, 205, 249, 3), ellipse(163, 773, 213, 812, 3), ellipse(1048, 260, 1100, 302, 3)]
place(pond[0], 'B14.8', 1.0, order=-9)
place(pond[1], 'B5.8', 1.0, order=-9)
place(pond[2], 'P14.2', 1.0, order=-9)
place(flip(pond[0]), 'P5.6', 0.9, order=-9)

# ── 鐵路與跨海鐵橋 ─────────────────────────────────────
track = raw.crop((86, 160, 124, 1040))
t = np.asarray(track, np.float32)
off = min(range(12, 60), key=lambda o: float(np.abs(t[-40:] - t[o:o + 40]).mean()))
t = np.concatenate([t, t[off + 40:off + 40 + 300]])
RW = round(38 * Z)
strip = Image.fromarray(t.astype(np.uint8)).resize((RW, round(len(t) * Z)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6, 60, 2))
edge = np.minimum(np.arange(RW), np.arange(RW)[::-1]) / 5
strip_m = Image.fromarray((np.tile(np.clip(edge, 0, 1), (strip.height, 1)) * 255).astype(np.uint8))
RUN = 16 * CELL + 40  # 從角落機場的中央到另一座機場


def lay(at, upright):
    im, m = strip.crop((0, 0, RW, RUN)), strip_m.crop((0, 0, RW, RUN))
    x, y = at
    if not upright:
        im, m = im.transpose(Image.ROTATE_90), m.transpose(Image.ROTATE_90)
        x, y = y, x
    art.paste(im, (round(x), round(y)), m)


SS = 2
top, low = 6 * CELL - 44, 11 * CELL + 44
for cx in (0.5 * CELL, 16.5 * CELL):  # 橋橫跨畫面中段，左右各一座
    sh = Image.new('L', (N, N), 0)
    ImageDraw.Draw(sh).rectangle([cx - 30, top + 40, cx + 62, low - 30], fill=150)
    sea_only = Image.fromarray((np.clip(dist / 4 + 0.5, 0, 1) * 255).astype(np.uint8)).resize((N, N))
    art.paste((3, 34, 70), (0, 0), ImageChops.multiply(sh.filter(ImageFilter.GaussianBlur(9)), sea_only))
    box = Image.new('RGBA', (CELL * SS, N * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(box)
    c = CELL * SS / 2
    for k in range(6):  # 橋墩
        y = (6 + k) * CELL * SS
        if 0 < k < 5:
            d.ellipse([c - 58 * SS, y - 8 * SS, c + 58 * SS, y + 26 * SS], fill=(205, 238, 246, 120))
        d.rectangle([c - 50 * SS, y - 11 * SS, c + 50 * SS, y + 21 * SS], fill=(92, 88, 84, 255))
        d.rectangle([c - 50 * SS, y - 11 * SS, c + 50 * SS, y + 9 * SS], fill=(186, 178, 164, 255))
        d.line([(c - 50 * SS, y - 11 * SS), (c + 50 * SS, y - 11 * SS)], fill=(232, 226, 212, 255), width=3)
    d.rectangle([c - 45 * SS, top * SS, c + 45 * SS, low * SS], fill=(58, 58, 60, 255))
    for s in (-1, 1):  # 兩側桁架
        a, b = c + s * 31 * SS, c + s * 43 * SS
        y, out = top * SS, True
        while y < low * SS - 10:
            d.line([(a if out else b, y), (b if out else a, y + 20 * SS)], fill=(150, 154, 158, 255), width=5)
            y += 20 * SS
            out = not out
        for v, w, tint in ((a, 5, (196, 200, 204)), (b, 7, (222, 224, 224))):
            d.line([(v, top * SS), (v, low * SS)], fill=(*tint, 255), width=w)
        d.line([(b + 5, top * SS), (b + 5, low * SS)], fill=(30, 32, 36, 255), width=3)
    box = box.resize((CELL, N), Image.LANCZOS)
    art.paste(box, (round(cx - CELL / 2), 0), box)

for k in (0.5, 16.5):
    lay((k * CELL - RW / 2, 0.5 * CELL - 20), True)
    lay((k * CELL - RW / 2, 0.5 * CELL - 20), False)

# ── 山岳、樹林與岩石 ───────────────────────────────────
hill = [ellipse(326, 52, 424, 120, 5), ellipse(880, 52, 1004, 122, 5), ellipse(143, 918, 250, 992, 5), ellipse(1034, 900, 1118, 985, 5), ellipse(262, 1050, 362, 1122, 5)]
place(hill[0], 'E15.4', 1.0)
place(hill[2], 'B3.6', 0.95, dx=0.1)
place(hill[4], 'E2.6', 1.0)
place(hill[1], 'N15.5', 1.0)
place(hill[3], 'P3.6', 1.0)
place(flip(hill[0]), 'M2.7', 0.95)
crag = [ellipse(350, 440, 390, 484, 3), ellipse(428, 288, 452, 310, 2)]
place(crag[0], 'E12.3', 0.95, dy=0.1)
place(flip(crag[0]), 'L7.6', 0.8, dy=-0.2)

wood = [trees(*b) for b in ((283, 181, 341, 225), (378, 194, 430, 237), (812, 184, 914, 252), (804, 430, 924, 502), (382, 410, 464, 480),
                            (806, 936, 916, 1010), (1046, 188, 1138, 256), (216, 58, 281, 114), (220, 128, 265, 174), (286, 126, 374, 172), (296, 382, 334, 407))]
for k, at, size in (
    (2, 'E16.2', .9), (0, 'C15.4', 1), (8, 'C16.3', 1), (1, 'E14.2', 1), (4, 'E13.1', .9), (3, 'E7.2', .9), (0, 'D10.6', 1), (9, 'D7.4', .95), (10, 'B10', 1),
    (7, 'B8.6', .9), (5, 'E3.6', .9), (1, 'D3.4', .95), (6, 'B4.8', .8), (8, 'C2.4', 1), (0, 'B2.6', .8), (10, 'E5.8', 1), (9, 'E1.9', .7), (1, 'B12.6', .9), (10, 'D12.2', .9),
    (5, 'M14.6', .85), (3, 'M11.6', .85), (9, 'O16.1', 1), (6, 'P15.4', .9), (7, 'M16.3', .9), (0, 'N13.8', .9), (4, 'N10.4', .9), (2, 'M6.3', .8), (1, 'O10.4', 1),
    (8, 'P10', 1), (10, 'P8.6', 1), (0, 'N6.3', 1), (5, 'M3.7', .8), (6, 'P2.5', .8), (9, 'O4.1', .8), (8, 'M4.9', 1), (1, 'N2.0', .9), (10, 'P12.6', 1), (8, 'P6.6', .8),
):
    piece = wood[k]
    place(flip(piece) if rnd.random() < 0.5 else piece, at, size, rnd.uniform(-.06, .06), rnd.uniform(-.06, .06))
rocks = [cut([(470, 164), (478, 160), (490, 165), (498, 166), (498, 173), (484, 180), (471, 178)], 1.2), cut([(458, 902), (466, 897), (479, 906), (480, 922), (470, 930), (458, 926)], 1.2)]
for k, at in ((0, 'G15.2'), (1, 'G3.6'), (0, 'K15.7'), (1, 'K14'), (0, 'K2.9'), (1, 'G10.2'), (0, 'K8.4')):
    place(rocks[k], at, 1.1, dy=.12 if at[0] == 'G' else -.12)

# ── 據點 ───────────────────────────────────────────────
city = [(194, 335), (199, 328), (199, 312), (213, 303), (222, 295), (245, 294), (249, 288), (250, 280), (254, 273), (256, 262), (259, 262), (261, 273), (265, 281), (267, 293), (277, 293),
        (278, 303), (289, 304), (296, 312), (297, 325), (303, 335), (303, 350), (286, 366), (270, 369), (228, 369), (218, 360), (215, 353), (202, 353), (194, 345)]
city2 = [(961, 340), (962, 330), (965, 312), (979, 300), (988, 296), (1015, 295), (1016, 285), (1020, 276), (1022, 266), (1025, 266), (1028, 276), (1032, 286), (1033, 295), (1042, 296),
         (1043, 306), (1057, 307), (1059, 318), (1061, 330), (1065, 338), (1065, 350), (1051, 358), (1040, 369), (1000, 371), (984, 361), (967, 353)]
for at, poly, size, dy in (
    ('C13', city, 0.9, 0), ('D9', shift(city, -2, 266), 0.74, .14), ('C5', shift(city, 2, 512), 0.9, 0),
    ('O13', city2, 0.9, 0), ('N9', shift(city2, 4, 266), 0.74, -.1), ('O5', shift(city2, 2, 510), 0.9, 0),
):
    if size > .8:  # 城市兩旁的樹林
        place(wood[7], at, .95, dx=-.82, dy=.02, order=-.4)
        place(wood[0], at, 1.0, dx=.78, dy=.3, order=-.2)
        place(wood[8], at, .9, dx=-.72, dy=.42, order=-.2)
    place(cut(poly, 0.8), at, size, dy=dy - .05)

depot = [(323, 582), (333, 574), (333, 567), (358, 566), (365, 572), (367, 562), (403, 562), (405, 573), (419, 571), (427, 572), (435, 582), (435, 622), (426, 633), (323, 633)]
depot2 = [(831, 582), (839, 574), (843, 567), (852, 567), (858, 573), (870, 573), (871, 562), (907, 562), (909, 572), (915, 567), (930, 567), (934, 573), (942, 582), (942, 632), (838, 633), (831, 624)]
place(cut(depot, 0.8), 'E9', 0.74, dy=-.1)
place(cut(depot2, 0.8), 'M9', 0.74, dy=.12)

camp = [(142, 445), (150, 435), (166, 432), (173, 412), (172, 400), (178, 390), (190, 397), (190, 430), (206, 440), (221, 422), (228, 412), (233, 430), (246, 450), (246, 468), (236, 490), (190, 493), (144, 490), (142, 468)]
camp2 = [(1015, 455), (1028, 440), (1033, 424), (1031, 414), (1040, 406), (1047, 420), (1052, 440), (1079, 428), (1088, 428), (1084, 398), (1098, 380), (1108, 394), (1106, 434), (1118, 448), (1119, 490), (1062, 498), (1030, 490), (1015, 470)]
for at, poly in (('B11', camp), ('B7', shift(camp, 0, 266)), ('P11', camp2), ('P7', shift(camp2, 0, 266))):
    place(cut(poly, 2.2), at, 0.88, dy=-.06)

# 機場：航線起點的光點蓋住了跑道一角，用另一側的圖樣補回來
mend = raw.crop((86, 122, 132, 147)).transpose(Image.FLIP_LEFT_RIGHT)
raw.paste(mend, (149, 122))
base_ = [(79, 143), (79, 92), (84, 72), (92, 66), (100, 63), (133, 63), (147, 66), (148, 56), (153, 50), (154, 44), (157, 44), (159, 52), (163, 58), (164, 68), (172, 62), (183, 60), (193, 64), (203, 70), (203, 108), (195, 112), (191, 143)]
air = cut(base_, 0.8)
for at, mirrored in (('A17', False), ('Q17', False), ('A1', True), ('Q1', True)):
    place(flip(air) if mirrored else air, at, 0.72, dx=-.2 if mirrored else .2, dy=.08 if at[0] == 'Q' else -.1, order=.3)

port = [(458, 782), (466, 776), (466, 767), (515, 767), (515, 754), (520, 748), (527, 748), (541, 735), (545, 737), (543, 747), (532, 759), (534, 767), (540, 768), (540, 785), (554, 785), (554, 804), (547, 807),
        (547, 818), (551, 811), (555, 811), (557, 822), (562, 827), (577, 825), (578, 830), (561, 843), (535, 855), (515, 858), (511, 848), (520, 839), (536, 833), (503, 833), (503, 859), (486, 859), (485, 827), (479, 825), (461, 823), (458, 816)]
dock = cut(port, 0.8)
quay = cut([(486, 829), (503, 829), (503, 859), (486, 859)], 0.6)
for at in ('G12', 'G6'):
    place(dock, at, 0.98, dx=-.02, dy=.02)
for at in ('K12', 'K6'):  # 東岸在上方，另接一段棧橋與陸地相連
    place(quay, at, 0.98, dx=.05, dy=-.62, order=-1)
    place(flip(dock), at, 0.98, dx=.02, dy=-.02)

for _, im, m, x, y in sorted(stage, key=lambda s: s[0]):
    art.paste(im, (x, y), m)

# ── 收尾：格線 ─────────────────────────────────────────
line = Image.new('L', (N, N), 0)
ld = ImageDraw.Draw(line)
for k in range(1, 17):
    ld.line([(k * CELL, 0), (k * CELL, N)], fill=150, width=3)
    ld.line([(0, k * CELL), (N, k * CELL)], fill=150, width=3)
art.paste((255, 255, 244), (0, 0), line)

out = Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
art.save(out / 'theater-2040.webp', quality=50, method=6)
art.resize((1190, 1190), Image.LANCZOS).save(out / 'theater-1190.webp', quality=56, method=6)


# ── 外框與桌面 ─────────────────────────────────────────
def tile(src, spots, size, over, w, h, name, soften=0.0, **how):
    """拼成上下左右都能接續的小塊：多拼一圈，再與對邊淡入淡出。"""
    a = quilt(src, spots, size, over, h + 48, w + 48)
    for axis, n in ((0, h), (1, w)):
        A = a if axis == 0 else a.transpose(1, 0, 2)
        t = np.linspace(0, 1, 48)[:, None, None]
        A[:48] = A[:48] * t + A[n:n + 48] * (1 - t)
    a = a[:h, :w]
    if soften:  # 去掉大範圍的明暗，鋪滿時才看不出重複
        wide = np.asarray(Image.fromarray(np.pad(a, ((h, h), (w, w), (0, 0)), mode='wrap').astype(np.uint8)).filter(ImageFilter.GaussianBlur(70)), np.float32)[h:-h, w:-w]
        a = a - (wide - a.mean((0, 1))) * soften
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(out / name, **how)


frame = np.asarray(Image.open(sys.argv[1]).convert('RGB'), np.float32)
leather = [(x, y) for x in (*range(22, 30), *range(1200, 1212)) for y in (*range(100, 104), *range(164, 168), *range(290, 294), *range(355, 359), *range(480, 484))]
tile(frame, [(x, y) for x, y in leather if frame[y:y + 32, x:x + 32].max() < 130], 32, 10, 160, 160, 'leather.webp', 1.0, quality=60, method=6)


# 桌面：順著木紋方向拉長的雜訊，顏色取自透視圖的桌面；在頻率上濾波，左右上下自然接續
def grainy(w, h, along_x, along_y):
    f = np.fft.fft2(rng.standard_normal((h, w)))
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None]
    v = np.fft.ifft2(f * np.exp(-2 * math.pi**2 * ((fx * along_x) ** 2 + (fy * along_y) ** 2))).real
    return v / v.std()


desk = np.asarray(Image.open(sys.argv[2]).convert('RGB').crop((0, 2, 1254, 84)), np.float32).reshape(-1, 3)
desk = desk[np.argsort(desk.mean(-1))]
tones = [desk[int(len(desk) * k)] for k in (0.04, 0.3, 0.6, 0.92)]
W, H = 1024, 640
v = 0.55 * grainy(W, H, 150, 9) + 0.5 * grainy(W, H, 70, 2.6) + 0.42 * grainy(W, H, 26, 0.8)
v = np.clip(0.5 + v * 0.26, 0, 1)
wood_ = np.stack([np.interp(v, (0, 0.35, 0.65, 1), [t[k] for t in tones]) for k in range(3)], -1)
Image.fromarray(np.clip(wood_ * 0.86, 0, 255).astype(np.uint8)).save(out / 'table.webp', quality=52, method=6)
print([(p.name, p.stat().st_size // 1024) for p in sorted(out.glob('*.webp'))])
