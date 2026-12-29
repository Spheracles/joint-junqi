"""背景音樂的樂譜與製作：四首都是為這個遊戲寫的。

用法：python3 tools/make_music.py <SoundFont> [曲名…]
需要 fluidsynth、ffmpeg、numpy 與 FluidR3_GM.sf2（MIT 授權）。輸出 audio/<曲名>.mp3。

每首都能無縫循環：整首連續演奏三遍，只取中間那一遍，前後各多留一小段，
播放時再用 loopStart 與 loopEnd 接起來，音檔壓縮產生的空白就不會影響接縫。
"""
import json
import random
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
EDGE = 0.25  # 前後各多留幾秒
RATE = 32000
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
TPQ = 480


def pitch(name):
    m = re.fullmatch(r'([A-G])([#b]?)(-?\d)', name)
    return NAMES[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


# 和弦：根音之上的音程
KINDS = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'sus': (0, 5, 7), 'add9': (0, 2, 4, 7), '6': (0, 4, 7, 9), '5': (0, 7)}


def chord(text):
    """'Bm7/D' → (低音的音名, [各音的音名])，音名以 0 到 11 表示。"""
    top, _, bass = text.partition('/')
    m = re.fullmatch(r'([A-G][#b]?)(.*)', top)
    root = pitch(m[1] + '0') % 12
    tones = [(root + i) % 12 for i in KINDS[m[2]]]
    return (pitch(bass + '0') % 12 if bass else root), tones


def near(pc, center):
    """離 center 最近、音名為 pc 的音高。"""
    return min((p for p in range(12, 108) if p % 12 == pc), key=lambda p: (abs(p - center), p))


class Song:
    def __init__(self, bpm, beats, seed=1):
        self.bpm, self.beats = bpm, beats
        self.tracks = {}
        self.notes = []  # (軌, 起點, 長度, 音高, 力度)
        self.curves = []  # (軌, 起點, 控制器, 數值)
        self.bars = 0
        self.rnd = random.Random(seed)

    def track(self, name, program, vol=90, pan=64, reverb=60, chorus=0, drums=False, loose=0.008):
        ch = 9 if drums else [c for c in range(16) if c != 9][sum(not t['drums'] for t in self.tracks.values())]
        self.tracks[name] = dict(ch=ch, program=program, vol=vol, pan=pan, reverb=reverb, chorus=chorus, drums=drums, loose=loose)

    def note(self, tr, at, length, p, vel=80):
        self.notes.append((tr, at, length, pitch(p) if isinstance(p, str) else p, vel))
        self.bars = max(self.bars, -(-(at + 0.001) // self.beats))

    def line(self, tr, bar, text, vel=80, shift=0, legato=0.97, accent=6):
        """旋律。text 以 | 分小節，每個音寫成 音名:拍數，r 為休止。"""
        for i, part in enumerate(x for x in text.split('|') if x.strip()):
            at = 0
            for tok in part.split():
                p, _, d = tok.partition(':')
                d = float(d or 1)
                if p != 'r':
                    self.note(tr, (bar + i) * self.beats + at, d * legato, pitch(p) + shift, vel + (accent if at == 0 else 0))
                at += d
            assert abs(at - self.beats) < 1e-6, f'{tr} 第 {bar + i} 小節有 {at} 拍：{part}'

    def pad(self, tr, bar, chords, center=60, vel=60, voices=3, over=1.0):
        """長音和弦，各聲部移動盡量小。"""
        last = [center - 5 + 5 * i for i in range(voices)]
        for i, c in enumerate(chords):
            _, tones = chord(c)
            pick, used = [], set()
            for v in last:
                pc = min((t for t in tones if t not in used or len(used) >= len(tones)), key=lambda t: abs(near(t, v) - v))
                used.add(pc)
                pick.append(near(pc, v))
            last = [round(p * 0.7 + (center - 5 + 5 * k) * 0.3) for k, p in enumerate(sorted(pick))]
            for p in sorted(set(pick)):
                self.note(tr, (bar + i) * self.beats, self.beats * over, p, vel)

    def bass(self, tr, bar, chords, pattern, center=38, vel=80):
        """低音。pattern 為 [(拍, 長度, 0 根音／5 五度／8 高八度, 力度差)]。"""
        for i, c in enumerate(chords):
            root, tones = chord(c)
            base = near(root, center)
            fifth = near(tones[2] if len(tones) > 2 else tones[1], base + 7)
            for at, d, w, dv in pattern:
                self.note(tr, (bar + i) * self.beats + at, d, {0: base, 5: fifth, 8: base + 12}[w], vel + dv)

    def arp(self, tr, bar, chords, order, step=0.5, center=60, vel=60, ring=1.5):
        """分解和弦。order 為和弦音的序號，可超過和弦音數（往上一個八度），None 為休止。"""
        for i, c in enumerate(chords):
            _, tones = chord(c)
            low = near(tones[0], center)
            stack = [low + ((t - tones[0]) % 12) for t in tones]
            for k, o in enumerate(order):
                if o is None:
                    continue
                p = stack[o % len(stack)] + 12 * (o // len(stack))
                left = self.beats - k * step  # 餘音只留到換和弦為止
                self.note(tr, (bar + i) * self.beats + k * step, min(step * ring, left), p, vel + (6 if k == 0 else 0))

    def beat(self, tr, bar, n, hits, vel=80):
        """鼓。hits 為 [(拍, 音, 力度差)]，連續 n 小節。"""
        for i in range(n):
            for at, p, dv in hits:
                self.note(tr, (bar + i) * self.beats + at, 0.4, p, vel + dv)

    def swell(self, tr, bar, points):
        """表情：[(從第幾小節起, 0 到 127)]，中間平滑過渡。"""
        for (a, x), (b, y) in zip(points, points[1:]):
            n = max(1, int((b - a) * self.beats * 4))
            for k in range(n):
                self.curves.append((tr, (bar + a + (b - a) * k / n) * self.beats, 11, round(x + (y - x) * k / n)))
        a, x = points[-1]
        self.curves.append((tr, (bar + a) * self.beats, 11, x))

    def midi(self, times):
        """標準 MIDI 檔，把整首連續演奏 times 遍。"""
        def var(n):
            out = [n & 127]
            while n > 127:
                n >>= 7
                out.insert(0, (n & 127) | 128)
            return bytes(out)

        span = self.bars * self.beats
        chunks = []
        for name, t in [(None, None), *self.tracks.items()]:
            ev = []
            if name is None:
                ev.append((0, 0, b'\xff\x51\x03' + struct.pack('>I', round(60e6 / self.bpm))[1:]))
            else:
                ch = t['ch']
                for cc, v in ((7, t['vol']), (10, t['pan']), (91, t['reverb']), (93, t['chorus']), (11, 110)):
                    ev.append((0, 0, bytes([0xB0 | ch, cc, v])))
                ev.append((0, 1, bytes([0xC0 | ch, t['program']])))
                rnd = random.Random(name)
                mine = [(at + (rnd.gauss(0, t['loose']) * self.bpm / 60), d, p, max(1, min(127, round(v + rnd.gauss(0, 2.5))))) for tr, at, d, p, v in self.notes if tr == name]
                for k in range(times):
                    off = k * span
                    for tr, at, cc, v in self.curves:
                        if tr == name:
                            ev.append((round((off + at) * TPQ), 2, bytes([0xB0 | ch, cc, max(0, min(127, v))])))
                    for at, d, p, v in mine:
                        a = max(0, off + at)
                        ev.append((round(a * TPQ), 4, bytes([0x90 | ch, p, v])))
                        ev.append((round((a + d) * TPQ), 3, bytes([0x80 | ch, p, 0])))
            ev.sort(key=lambda e: (e[0], e[1]))
            data, now = b'', 0
            for at, _, b in ev:
                data += var(at - now) + b
                now = at
            data += b'\x00\xff\x2f\x00'
            chunks.append(b'MTrk' + struct.pack('>I', len(data)) + data)
        return b'MThd' + struct.pack('>IHHH', 6, 1, len(chunks), TPQ) + b''.join(chunks)


# ── 主頁：《兩岸旌旗》D 大調，開闊而有英雄氣概 ──
def home():
    s = Song(92, 4)
    s.track('horn', 60, 81, 52, 78)
    s.track('strings', 48, 88, 74, 80)
    s.track('cello', 42, 80, 84, 70)
    s.track('bass', 43, 94, 60, 50)
    s.track('harp', 46, 88, 40, 80)
    s.track('flute', 77, 78, 70, 85)
    s.track('koto', 107, 92, 48, 75)
    s.track('trumpet', 56, 74, 58, 78)
    s.track('pizz', 45, 79, 80, 70)
    s.track('timp', 47, 97, 64, 75)
    s.track('taiko', 116, 102, 64, 70)
    s.track('choir', 52, 75, 64, 90)
    s.track('kit', 48, 107, 64, 65, drums=True)
    a = ['D', 'G6', 'D/F#', 'A', 'Bm7', 'G', 'A', 'D']
    b = ['Bm', 'F#m', 'G', 'D', 'Em', 'Bm', 'G', 'A']
    c = ['D', 'A/C#', 'Bm7', 'G', 'D/F#', 'G', 'Em7', 'Asus']
    theme = ('A4:1.5 B4:.5 D5:2 | E5:1 D5:.5 B4:.5 A4:2 | F#4:1 A4:1 B4:1.5 A4:.5 | E4:3 r:1 |'
             'A4:1.5 B4:.5 D5:1 E5:1 | F#5:1.5 E5:.5 D5:1 B4:1 | A4:1 B4:.5 D5:.5 E5:1.5 C#5:.5 | D5:3 r:1')
    # 一、號角獨自唱出主題
    s.line('horn', 0, theme, 72, shift=-12)
    s.pad('strings', 0, a, 62, 56)
    s.swell('strings', 0, [(0, 70), (3, 100), (4, 82), (7, 108), (8, 96)])
    s.arp('harp', 0, a, [0, 1, 2, 3, 4, 3, 2, 1], 0.5, 50, 58)
    s.bass('bass', 0, a, [(0, 3.6, 0, 0)], 38, 70)
    s.beat('taiko', 0, 8, [(0, 41, 0), (2.5, 41, -22)], 66)
    # 二、弦樂接過來，往小調走一趟
    s.line('strings', 8, 'F#5:2 E5:1 D5:1 | C#5:1.5 B4:.5 A4:2 | B4:1 D5:1 G5:1.5 F#5:.5 | F#5:3 r:1 |'
           'G5:1.5 F#5:.5 E5:1 D5:1 | F#5:1 D5:1 B4:2 | B4:1 D5:1 E5:1 G5:1 | A5:2 E5:1 C#5:1', 82)
    s.swell('strings', 8, [(0, 92), (3, 112), (4, 96), (8, 122)])
    s.line('cello', 8, 'B3:2 F#3:2 | A3:2 C#4:2 | D4:2 B3:2 | A3:2 D3:2 | B3:2 G3:2 | F#3:2 B3:2 | G3:2 B3:2 | C#4:2 E4:2', 74)
    s.pad('choir', 8, b, 60, 50)
    s.arp('pizz', 8, b, [0, None, 2, None, 1, None, 2, 3], 0.5, 50, 66, ring=0.8)
    s.arp('harp', 8, b, [0, 2, 3, 4, 5, 4, 3, 2], 0.5, 47, 50)
    s.bass('bass', 8, b, [(0, 1.8, 0, 0), (2, 1.8, 5, -8)], 38, 76)
    s.beat('taiko', 8, 8, [(0, 41, 0), (2, 45, -16), (3.5, 41, -20)], 72)
    s.beat('kit', 14, 1, [(k / 4 + 2, 38, k * 3 - 36) for k in range(8)], 70)
    s.beat('kit', 15, 1, [(k / 4, 38, k * 2 - 26) for k in range(16)], 72)
    s.beat('timp', 15, 1, [(k / 4 + 2, 45, k * 4 - 26) for k in range(8)], 84)
    # 三、銅管齊奏主題，全隊前進
    s.line('trumpet', 16, theme, 84)
    s.line('horn', 16, theme, 88, shift=-12)
    s.line('flute', 16, theme, 58, shift=12)
    s.swell('strings', 16, [(0, 104), (4, 112), (8, 100)])
    for i, name in enumerate(a):
        root, tones = chord(name)
        for k in range(8):
            for t in tones[:3]:
                s.note('strings', (16 + i) * 4 + k / 2, 0.42, near(t, 66), 62 + (10 if k % 4 == 0 else 0))
    s.line('cello', 16, 'D3:2 A3:2 | B3:2 G3:2 | F#3:2 A3:2 | E3:2 A3:2 | B3:2 D4:2 | B3:2 G3:2 | E3:2 A3:2 | D3:3 r:1', 80)
    s.pad('choir', 16, a, 60, 62)
    s.bass('bass', 16, a, [(0, 0.9, 0, 6), (1, 0.45, 0, -8), (1.5, 0.45, 0, -10), (2, 0.9, 5, 0), (3, 0.9, 0, -6)], 38, 80)
    s.beat('taiko', 16, 8, [(0, 41, 8), (1.5, 41, -14), (2, 45, 0), (3, 41, -8), (3.5, 45, -16)], 80)
    s.beat('kit', 16, 8, [(0, 38, 0), (0.75, 38, -24), (1, 38, -10), (2, 38, -2), (2.5, 38, -24), (2.75, 38, -26), (3, 38, -8), (3.5, 38, -18)], 58)
    s.beat('kit', 16, 1, [(0, 49, 0)], 84)
    s.beat('kit', 20, 1, [(0, 49, -12)], 84)
    s.beat('timp', 16, 7, [(0, 38, 0), (2, 45, -10)], 84)
    s.beat('timp', 23, 1, [(0, 38, 6), (1, 45, -14), (1.5, 45, -10), (2, 38, 2)], 84)
    # 四、安靜下來，箏與尺八一問一答，再回到開頭
    s.arp('koto', 24, c, [0, 2, 3, 4, 5, 4, 3, 2], 0.5, 50, 70, ring=2.5)
    s.line('flute', 24, 'r:2 A4:1 B4:1 | A4:3 r:1 | r:2 F#5:1 E5:1 | D5:3 r:1 | r:1 A4:1 D5:1 E5:1 | D5:1.5 B4:.5 G4:2 | B4:1 A4:.5 G4:.5 E4:2 | A4:3 r:1', 72)
    s.pad('strings', 24, c, 60, 50)
    s.swell('strings', 24, [(0, 88), (4, 96), (7, 84), (8, 70)])
    s.bass('bass', 24, c, [(0, 3.7, 0, 0)], 38, 64)
    s.beat('taiko', 24, 8, [(0, 41, 0)], 54)
    return s


# ── 美術圖鑑：《展間裡的音樂盒》G 大調三拍子，輕巧、帶點童趣 ──
def gallery():
    s = Song(126, 3)
    s.track('box', 10, 92, 58, 80)
    s.track('celesta', 8, 83, 80, 80)
    s.track('pizz', 45, 82, 46, 60)
    s.track('low', 32, 101, 64, 40)
    s.track('clarinet', 71, 64, 74, 72)
    s.track('strings', 49, 66, 64, 80)
    s.track('marimba', 12, 74, 40, 65)
    s.track('glock', 9, 87, 90, 82)
    s.track('harp', 46, 88, 84, 78)
    s.track('kit', 0, 95, 64, 55, drums=True)
    a = ['G', 'Em', 'C6', 'D', 'G', 'Em', 'Am7', 'D7', 'G', 'B7', 'Em', 'C6', 'G/D', 'D7', 'G', 'G']
    b = ['C', 'D', 'Bm', 'Em', 'Am', 'D', 'G', 'G7', 'C', 'Cm', 'G/B', 'E7', 'A7', 'A7', 'D7', 'D7']
    tune = ('B4 D5 G5 | F#5 E5 B4 | C5 E5 A5 | G5 F#5:2 | D5 G5 B5 | A5 G5 E5 | C5 E5 G5 | F#5:2 D5 |'
            'B4 D5 G5 | F#5 D#5 B4 | E5 G5 B5 | A5 G5 E5 | D5 G5 B5 | C6 A5 F#5 | G5:2 D5 | G5:1 r:2')
    dance = [(0, 0.8, 0, 0)]

    def waltz(bar, chords, vel):
        s.bass('low', bar, chords, dance, 40, vel + 6)
        for i, c in enumerate(chords):
            _, tones = chord(c)
            for beat in (1, 2):
                for t in tones[-3:]:
                    s.note('pizz', (bar + i) * 3 + beat, 0.35, near(t, 62), vel - 8 * (beat == 2))

    s.line('box', 0, tune, 78)
    waltz(0, a, 58)
    s.arp('harp', 8, a[8:], [0, None, 2, None, 4, None], 0.5, 55, 42)
    s.line('clarinet', 16, 'E5:2 G5 | F#5:2 A5 | D5:2 F#5 | E5:3 | C5:2 E5 | D5:2 F#5 | B4:3 | D5 F5 B4 |'
           'E5:2 G5 | Eb5:2 G5 | D5:2 B4 | G#4 B4 D5 | C#5:2 E5 | G5:2 E5 | F#5:2 E5 | C5 A4 F#4', 76, shift=-12)
    s.pad('strings', 16, b, 64, 48)
    s.arp('celesta', 16, b, [0, 2, 3, 4, 3, 2], 0.5, 72, 50)
    waltz(16, b, 54)
    s.beat('kit', 16, 16, [(0, 81, 0), (2, 81, -16)], 44)
    s.line('box', 32, tune, 82)
    s.line('glock', 32, tune, 50, shift=12)
    s.arp('marimba', 32, a, [0, 2, 1, 2, 3, 2], 0.5, 55, 62, ring=0.8)
    s.line('clarinet', 32, 'D5:3 | B4:3 | A4:3 | D5:2 C5 | B4:3 | E5:3 | C5:2 A4 | D5:3 | D5:3 | D#5:2 F#5 | E5:3 | G5:2 E5 | D5:3 | C5:2 A4 | B4:3 | B4:1 r:2', 60, shift=-12)
    s.pad('strings', 32, a, 64, 44)
    waltz(32, a, 60)
    s.beat('kit', 32, 15, [(0, 76, 0), (1, 77, -10), (2, 77, -14), (2.5, 77, -24)], 48)
    s.beat('kit', 32, 16, [(0, 81, 0)], 40)
    return s


# ── 人物介紹：《卷中人》D 小調，沉靜的尺八、箏與大提琴 ──
def people():
    s = Song(66, 4)
    s.track('flute', 77, 85, 56, 95, loose=0.014)
    s.track('koto', 107, 101, 44, 80, loose=0.012)
    s.track('cello', 42, 90, 76, 85, loose=0.012)
    s.track('strings', 49, 91, 66, 95)
    s.track('harp', 46, 93, 86, 85, loose=0.012)
    s.track('choir', 52, 85, 62, 100)
    s.track('bass', 43, 91, 60, 60)
    s.track('bell', 14, 74, 90, 110)
    a = ['Dm', 'Dm/C', 'Bb', 'F', 'Gm', 'Dm', 'Asus', 'Am']
    b = ['Bb', 'C', 'Am', 'Dm', 'Gm', 'C', 'F', 'A']
    c = ['Dm', 'Bb', 'F', 'C', 'Gm', 'Dm', 'Bb', 'A']
    d = ['Dm', 'C', 'Bb', 'Asus']
    s.line('flute', 0, 'A4:2 D5:2 | C5:1 D5:.5 C5:.5 A4:2 | D5:1.5 F5:.5 D5:1 C5:1 | A4:3 r:1 | G4:1 A4:1 C5:1 D5:1 | F5:1.5 E5:.5 D5:2 | E5:1 D5:1 A4:2 | A4:3 r:1', 72)
    s.arp('koto', 0, a, [0, 2, 3, 4, 3, 2, 1, 2], 0.5, 50, 60, ring=3)
    s.pad('strings', 0, a, 60, 48)
    s.swell('strings', 0, [(0, 72), (2, 96), (4, 80), (6, 100), (8, 78)])
    s.bass('bass', 0, a, [(0, 3.8, 0, 0)], 38, 60)
    s.line('cello', 8, 'F4:2 D4:1 F4:1 | G4:2 E4:1 G4:1 | A4:3 E4:1 | F4:1.5 E4:.5 D4:2 | Bb3:1 D4:1 G4:2 | E4:1 G4:1 C5:2 | A4:3 G4:.5 F4:.5 | E4:2 C#4:2', 80)
    s.swell('cello', 8, [(0, 84), (3, 112), (4, 92), (6, 118), (8, 88)])
    s.arp('harp', 8, b, [0, 1, 2, 3, 4, 3, 2, 1], 0.5, 48, 54, ring=2.5)
    s.pad('choir', 8, b, 62, 54)
    s.pad('strings', 8, b, 57, 42)
    s.swell('choir', 8, [(0, 70), (4, 100), (8, 80)])
    s.swell('strings', 8, [(0, 78), (6, 100), (8, 90)])
    s.bass('bass', 8, b, [(0, 3.8, 0, 0)], 38, 64)
    s.line('flute', 16, 'D5:1 F5:1 A5:2 | G5:.5 F5:.5 D5:1 F5:2 | C5:1 F5:1 A5:1 F5:1 | G5:1.5 F5:.5 E5:1 C5:1 | D5:1 G5:1 F5:1 D5:1 | F5:1 E5:.5 D5:.5 A4:2 | Bb4:1 D5:1 F5:2 | E5:3 r:1', 78)
    s.line('cello', 16, 'A3:2 F3:2 | D4:2 Bb3:2 | A3:2 C4:2 | G3:2 E3:2 | Bb3:2 G3:2 | A3:2 F3:2 | D4:2 Bb3:2 | C#4:2 A3:2', 74)
    s.swell('cello', 16, [(0, 90), (4, 108), (8, 86)])
    s.arp('koto', 16, c, [0, 2, 3, 5, 4, 3, 2, 3], 0.5, 50, 60, ring=3)
    s.arp('harp', 16, c, [None, 4, None, 5, None, 4, None, 3], 0.5, 48, 44, ring=2)
    s.pad('strings', 16, c, 62, 56)
    s.pad('choir', 16, c, 64, 50)
    s.swell('strings', 16, [(0, 90), (3, 116), (5, 98), (7, 112), (8, 84)])
    s.swell('choir', 16, [(0, 80), (3, 104), (8, 74)])
    s.bass('bass', 16, c, [(0, 3.8, 0, 0)], 38, 68)
    s.line('koto', 24, 'D5:.5 A4:.5 F4:.5 A4:.5 D5:1 F5:1 | E5:.5 C5:.5 G4:.5 C5:.5 E5:1 G5:1 | F5:.5 D5:.5 Bb4:.5 D5:.5 F5:1 D5:1 | E5:1 D5:1 A4:2', 78, legato=1.8)
    s.pad('strings', 24, d, 60, 58)
    s.swell('strings', 24, [(0, 84), (2, 90), (4, 70)])
    s.bass('bass', 24, d, [(0, 3.8, 0, 0)], 38, 56)
    for bar in (0, 8, 16, 24):
        s.note('bell', bar * 4, 4, 'D4', 46)
    return s


# ── 戰鬥畫面：《一步一分鐘》D 小調，低音弦樂推著走，緊張但不搶戲 ──
def battle():
    s = Song(124, 4)
    s.track('spic', 42, 125, 76, 50, loose=0.005)
    s.track('deep', 43, 117, 58, 45, loose=0.005)
    s.track('hit', 1, 94, 64, 50, loose=0.004)
    s.track('horn', 60, 68, 50, 78)
    s.track('bone', 57, 59, 80, 70)
    s.track('trumpet', 56, 73, 58, 75)
    s.track('strings', 48, 85, 68, 78)
    s.track('trem', 44, 85, 70, 80)
    s.track('choir', 52, 71, 64, 90)
    s.track('shami', 106, 91, 44, 60)
    s.track('pizz', 45, 88, 84, 60)
    s.track('cello', 42, 86, 72, 75)
    s.track('taiko', 116, 102, 64, 62, loose=0.005)
    s.track('timp', 47, 104, 64, 72)
    s.track('kit', 48, 114, 64, 55, drums=True, loose=0.005)
    first = ['Dm', 'Dm', 'Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'A']
    main = ['Dm', 'Am', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A', 'Dm', 'F', 'C', 'Gm', 'Bb', 'C', 'Dm', 'A']
    dark = ['Dm', 'Dm', 'Eb', 'Dm', 'Gm', 'Gm', 'Eb', 'A']
    slow = ['Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'Gm', 'A']
    rise = ['Dm', 'Dm/C', 'Bb', 'Gm', 'Gm', 'Bb', 'Asus', 'A']
    theme = ('A4:1.5 C5:.5 D5:2 | E5:1 D5:.5 C5:.5 A4:2 | D5:1 Bb4:1 F5:1.5 D5:.5 | E5:3 r:1 |'
             'A4:1.5 C5:.5 D5:1 E5:1 | F5:1.5 E5:.5 D5:1 A4:1 | Bb4:1 D5:1 G5:1.5 F5:.5 | E5:2 C#5:2 |'
             'D5:1 F5:1 A5:2 | G5:.5 A5:.5 F5:1 C5:2 | G5:1.5 F5:.5 E5:1 C5:1 | Bb4:1 D5:1 G5:2 |'
             'F5:1.5 G5:.5 F5:1 D5:1 | E5:1 F5:1 G5:2 | A5:2 F5:1 D5:1 | E5:3 r:1')

    def drive(bar, chords, vel):
        """推進的低音音型，重音落在三、三、二。"""
        for i, name in enumerate(chords):
            root, tones = chord(name)
            low = near(root, 50)
            third, fifth = (low + (t - root) % 12 for t in tones[1:3])
            for k, p in enumerate((low, low, low, third, low, low, fifth, third)):
                v = vel + (12 if k in (0, 3, 6) else -6)
                at = (bar + i) * 4 + k / 2
                s.note('spic', at, 0.3, p, v)
                s.note('deep', at, 0.3, low - 12 if k not in (3, 6) else p - 12, v)
                if k in (0, 3, 6):
                    s.note('hit', at, 0.3, p, v - 6)

    big = [(0, 41, 10), (1.5, 41, -4), (3, 41, 0), (3.5, 45, -12)]
    small = [(0, 41, 4), (0.5, 48, -34), (1, 48, -26), (1.5, 41, -10), (2, 48, -30), (2.5, 48, -36), (3, 45, -8), (3.5, 48, -28)]
    # 一、前奏
    drive(0, first, 72)
    s.beat('taiko', 0, 8, small, 80)
    s.arp('pizz', 0, first, [3, None, 2, 3, None, 2, 4, None], 0.5, 50, 58, ring=0.8)
    s.pad('trem', 4, first[4:], 62, 48)
    s.swell('trem', 4, [(0, 50), (4, 112)])
    s.beat('kit', 7, 1, [(k / 4 + 2, 38, k * 4 - 34) for k in range(8)], 72)
    # 二、法國號的主題，是主頁旋律的小調版本
    drive(8, main, 78)
    s.line('horn', 8, theme, 86, shift=-12)
    s.pad('strings', 8, main, 62, 54)
    s.swell('strings', 8, [(0, 78), (7, 104), (8, 86), (16, 114)])
    s.beat('taiko', 8, 16, big, 82)
    s.beat('taiko', 16, 8, [(1, 48, -30), (2, 48, -26), (2.5, 48, -34)], 82)
    s.beat('timp', 8, 16, [(0, 38, 0)], 70)
    s.beat('kit', 8, 1, [(0, 49, 0)], 70)
    s.beat('kit', 23, 1, [(k / 4 + 2, 38, k * 4 - 36) for k in range(8)], 72)
    # 三、突然收斂，只剩時鐘和三味線
    riff = 'D4:.5 r:.5 D4:.5 F4:.5 r:.5 D4:.5 A3:.5 C4:.5'
    s.line('shami', 24, f'{riff} | {riff} | Eb4:.5 r:.5 Eb4:.5 G4:.5 r:.5 Eb4:.5 Bb3:.5 C4:.5 | {riff} |'
           'D4:.5 r:.5 D4:.5 G4:.5 r:.5 D4:.5 Bb3:.5 D4:.5 | D4:.5 r:.5 D4:.5 G4:.5 r:.5 A4:.5 G4:.5 D4:.5 | Eb4:.5 r:.5 Eb4:.5 G4:.5 r:.5 Bb4:.5 G4:.5 Eb4:.5 | E4:.5 r:.5 E4:.5 A4:.5 r:.5 G4:.5 E4:.5 C#4:.5', 78, legato=0.8)
    s.pad('trem', 24, dark, 62, 46)
    s.swell('trem', 24, [(0, 62), (4, 84), (8, 116)])
    s.bass('pizz', 24, dark, [(0, 0.5, 0, 0), (1.5, 0.5, 5, -10), (3, 0.5, 0, -6)], 44, 80)
    s.bass('deep', 24, dark, [(0, 3.6, 0, 0)], 38, 58)
    s.beat('kit', 24, 8, [(0, 76, 0), (1, 77, -8), (2, 76, -4), (3, 77, -8)], 58)
    s.beat('taiko', 24, 7, [(0, 41, 0), (3, 41, -16)], 66)
    s.beat('taiko', 31, 1, [(k / 2, 45 if k % 2 else 41, k * 4 - 28) for k in range(8)], 92)
    s.beat('kit', 31, 1, [(k / 4, 38, k * 3 - 48) for k in range(16)], 80)
    # 四、全隊齊奏
    drive(32, main, 84)
    s.line('trumpet', 32, theme, 82)
    s.line('horn', 32, theme, 88, shift=-12)
    s.pad('bone', 32, main, 52, 66, over=0.9)
    s.pad('choir', 32, main, 64, 70)
    s.pad('strings', 32, main, 70, 62)
    s.swell('strings', 32, [(0, 96), (8, 108), (16, 118)])
    s.beat('taiko', 32, 16, big, 88)
    s.beat('taiko', 32, 16, [(1, 48, -30), (2, 48, -24), (2.5, 48, -34)], 86)
    s.beat('timp', 32, 16, [(0, 38, 4), (2, 45, -12)], 76)
    s.beat('kit', 32, 16, [(1, 38, 0), (1.75, 38, -24), (3, 38, 2), (3.5, 38, -22), (3.75, 38, -20)], 56)
    for bar in (32, 40):
        s.beat('kit', bar, 1, [(0, 49, 0)], 82)
    # 五、慢一倍的喘息，大提琴獨奏
    s.line('cello', 48, 'D4:2 F4:2 | C4:3 A3:1 | E4:2 G4:1 E4:1 | F4:3 E4:.5 D4:.5 | D4:1 F4:1 Bb4:2 | A4:3 G4:1 | Bb4:1.5 A4:.5 G4:2 | E4:2 C#4:2', 84)
    s.swell('cello', 48, [(0, 92), (3, 114), (4, 98), (6, 120), (8, 92)])
    s.pad('choir', 48, slow, 60, 56)
    s.pad('strings', 48, slow, 60, 50)
    s.swell('strings', 48, [(0, 88), (6, 108), (8, 84)])
    s.bass('deep', 48, slow, [(0, 1.8, 0, 0), (2, 1.8, 5, -8)], 38, 66)
    s.bass('pizz', 48, slow, [(0, 0.5, 8, 0), (1, 0.5, 5, -10), (2, 0.5, 8, -4), (3, 0.5, 5, -10)], 44, 62)
    s.beat('taiko', 48, 8, [(0, 41, 4), (2.5, 41, -20)], 76)
    # 六、重新集結，接回前奏
    drive(56, rise, 70)
    s.pad('trem', 56, rise, 66, 54)
    s.swell('trem', 56, [(0, 56), (7, 118), (8, 100)])
    s.line('horn', 56, 'r:4 | r:4 | D4:4 | D4:2 G4:2 | G4:2 Bb4:2 | D5:3 r:1 | E5:4 | E5:2 C#5:1 r:1', 72, shift=-12)
    s.beat('taiko', 56, 6, small, 76)
    s.beat('taiko', 62, 2, big, 84)
    s.beat('kit', 63, 1, [(k / 4, 38, k * 3 - 46) for k in range(16)], 78)
    return s


SONGS = {'home': (home, -20, -1), 'gallery': (gallery, -21, 0), 'people': (people, -21, -1), 'battle': (battle, -20, -4)}  # 樂譜、響度、低音增減


def clashes(s):
    """找出同時發聲、相差半音的長音，檢查和聲用。"""
    long = sorted((at, at + d, p, tr) for tr, at, d, p, v in s.notes if d >= 0.9 and not s.tracks[tr]['drums'] and tr not in ('taiko', 'timp', 'bell'))
    out = []
    for i, (a, b, p, tr) in enumerate(long):
        for a2, b2, q, tr2 in long[i + 1:]:
            if a2 >= b:
                break
            if min(b, b2) - a2 >= 0.9 and abs(p - q) % 12 in (1, 11):
                out.append((int(a2 // s.beats), tr, p, tr2, q))
    return out


def loudness(source):
    log = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *source, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = log[log.rindex('Summary:'):]
    return float(re.search(r'I:\s+(-?[\d.]+)', tail)[1]), float(re.search(r'Peak:\s+(-?[\d.]+)', tail)[1])


def make(name, font):
    write, target, low = SONGS[name]
    s = write()
    span = s.bars * s.beats * 60 / s.bpm
    with tempfile.TemporaryDirectory() as d:
        mid, raw, mix = (f'{d}/{x}' for x in ('a.mid', 'a.wav', 'b.wav'))
        Path(mid).write_bytes(s.midi(3))
        subprocess.run(['fluidsynth', '-ni', '-q', '-r', '44100', '-g', '0.5', '-o', 'synth.reverb.room-size=0.72', '-o', 'synth.reverb.damp=0.25', '-o', 'synth.reverb.level=0.55', '-o', 'synth.reverb.width=0.9', '-F', raw, font, mid], check=True, capture_output=True)
        # 低頻修掉、壓縮起伏，再取中間那一遍
        chain = f'highpass=f=42,bass=g={low}:f=110,equalizer=f=260:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1.2:g=-1.5,acompressor=threshold=0.09:ratio=2.2:attack=25:release=260:makeup=1.6,aresample={RATE}'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw, '-af', f'{chain},atrim=start={span - EDGE}:end={2 * span + EDGE},asetpts=PTS-STARTPTS', '-c:a', 'pcm_f32le', '-f', 'f32le', raw + '.pcm'], check=True)
        x = np.fromfile(raw + '.pcm', np.float32).reshape(-1, 2)
        edge, n = round(EDGE * RATE), round(span * RATE)
        body = x[edge:edge + n].copy()
        k = np.linspace(0, 1, edge)[:, None]  # 殘響每一遍都略有不同，結尾淡入開頭之前的那一段，接縫才會完全吻合
        body[-edge:] = body[-edge:] * np.cos(k * np.pi / 2) ** 2 + x[:edge] * np.sin(k * np.pi / 2) ** 2
        np.concatenate([body[-edge:], body, body[:edge]]).astype(np.float32).tofile(mix)
        pcm = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2']
        now, peak = loudness([*pcm, '-i', mix])
        gain = target - now
        out = ROOT / 'audio' / f'{name}.mp3'
        out.parent.mkdir(exist_ok=True)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *pcm, '-i', mix, '-af', f'volume={gain}dB,alimiter=limit=0.85:level=false', '-c:a', 'libmp3lame', '-b:a', '104k', '-compression_level', '0', '-map_metadata', '-1', '-id3v2_version', '0', str(out)], check=True)
    print(json.dumps({'曲': name, '循環秒數': round(span, 4), '響度': target, '原本峰值': round(peak + gain, 1), 'KB': out.stat().st_size // 1024, '半音相撞': clashes(s)}, ensure_ascii=False))


if __name__ == '__main__':
    for song in sys.argv[2:] or SONGS:
        make(song, sys.argv[1])
