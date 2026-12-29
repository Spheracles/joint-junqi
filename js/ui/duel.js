// 模型的交戰動畫：把攻守雙方放大到棋盤前面，贏的一方用自己的武器出手，輸的一方倒下。
// 只收得到棋盤上看得見的樣子；還沒公開的敵棋一律是蓋著布的模型，動作、特效與聲音也都一樣。

import { attack, fall, feint, idle, styleOf, tipsOf } from '../model/acts.js';
import { meshOf } from '../model/cast.js';
import { TALL, WIDE, painter } from '../model/gl.js';
import * as sound from './sound.js';

const { abs, cos, hypot, max, min, PI, random, round, sin } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const ROOM = 1.5; // 畫面比棋盤上的小圖多留一半，舉槍倒地才不會被切掉
const BASE = 0.5 + (0.95 * cos((27 * PI) / 180)) / (2 * TALL * ROOM); // 底座中心在畫面的高度
const APART = 2.5; // 兩枚棋子相距多遠，以模型的長度為單位
export const SPAN = [6.2, 3.8]; // 整個舞台的寬與高
const GROUND = SPAN[1] * 0.8; // 地面在舞台的高度

const rnd = (a, b) => a + (b - a) * random();
const TEAM = ['#b01e2c', '#2450c8'];
const METAL = ['#f0b546', '#dfe1e8'];

// ── 特效 ──
let puffs = null;
/** 事先畫好的柔邊圓點，煙與火光都用它，比每次畫漸層快。 */
function blob(color) {
  puffs ||= new Map();
  let c = puffs.get(color);
  if (!c) {
    c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, color);
    g.addColorStop(0.45, `${color}b0`);
    g.addColorStop(1, `${color}00`);
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    puffs.set(color, c);
  }
  return c;
}

/** 一群會移動、變大、淡出的小東西。長度以模型的單位計，時間以秒計。 */
class Sparks {
  constructor(floor = GROUND) { this.list = []; this.floor = floor; }

  add(kind, x, y, o = {}) {
    this.list.push({ kind, x, y, vx: 0, vy: 0, g: 0, drag: 0, r: 0.1, grow: 0, life: 0.4, age: -(o.wait || 0), spin: 0, turn: 0, color: '#ffffff', fade: 1, ...o });
  }

  step(dt) {
    for (const p of this.list) {
      p.age += dt;
      if (p.age < 0) continue;
      p.vy += p.g * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.turn += p.spin * dt;
      if (p.floor !== undefined && p.y > p.floor) { p.y = p.floor; p.vy *= -0.35; p.vx *= 0.6; p.spin *= 0.5; }
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  draw(c, u, under) {
    for (const p of this.list) {
      if (p.age < 0 || !!p.under !== under) continue;
      const q = p.age / p.life;
      const r = max(0.001, p.r + p.grow * (1 - (1 - q) ** 2)) * u;
      const x = p.x * u;
      const y = p.y * u;
      c.globalAlpha = clamp((p.alpha ?? 1) * (p.fade ? (1 - q) ** p.fade : 1));
      c.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      if (p.kind === 'puff') c.drawImage(blob(p.color), x - r, y - r, r * 2, r * 2);
      else if (p.kind === 'line') {
        const l = hypot(p.vx, p.vy) || 1;
        c.strokeStyle = p.color;
        c.lineWidth = max(1, (p.thick || 0.03) * u);
        c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - (p.vx / l) * r, y - (p.vy / l) * r); c.stroke();
      } else if (p.kind === 'ring') {
        c.strokeStyle = p.color;
        c.lineWidth = max(1, (p.thick || 0.07) * u * (1 - q));
        c.beginPath(); c.ellipse(x, y, r, r * (p.flat || 1), 0, 0, PI * 2); c.stroke();
      } else {
        c.save();
        c.translate(x, y); c.rotate(p.turn);
        c.fillStyle = p.color;
        if (p.kind === 'bit') { c.scale(1, 0.4 + 0.6 * abs(cos(p.turn * 1.7))); c.fillRect(-r, -r * 0.7, r * 2, r * 1.4); }
        else if (p.kind === 'drop') { c.beginPath(); c.ellipse(0, 0, r * 0.6, r, 0, 0, PI * 2); c.fill(); }
        else if (p.kind === 'bubble') { c.strokeStyle = p.color; c.lineWidth = max(1, 0.022 * u); c.beginPath(); c.arc(0, 0, r, 0, PI * 2); c.stroke(); }
        else {
          c.beginPath();
          const n = p.points || 5;
          for (let i = 0; i < n * 2; i++) { const a = (i * PI) / n - PI / 2; const d = i % 2 ? r * (p.sharp || 0.42) : r; c.lineTo(cos(a) * d, sin(a) * d); }
          c.closePath(); c.fill();
        }
        c.restore();
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  // ── 現成的組合 ──
  smoke(x, y, n, size = 1, color = '#6f6a68', o = {}) { for (let i = 0; i < n; i++) this.add('puff', x + rnd(-0.16, 0.16) * size, y + rnd(-0.12, 0.12) * size, { vx: rnd(-0.7, 0.7) * size, vy: rnd(-1.3, -0.2) * size, drag: 2.4, r: 0.14 * size, grow: rnd(0.2, 0.44) * size, life: rnd(0.35, 0.8), color, alpha: 0.75, wait: rnd(0, 0.06), ...o }); }

  fire(x, y, size = 1) {
    this.add('puff', x, y, { r: 0.5 * size, grow: 0.55 * size, life: 0.16, color: '#fff3c0', add: true });
    for (let i = 0; i < 9; i++) { const a = rnd(0, PI * 2); const v = rnd(0.5, 2.2) * size; this.add('puff', x, y, { vx: cos(a) * v, vy: sin(a) * v - 0.4, drag: 4, r: 0.2 * size, grow: 0.22 * size, life: rnd(0.2, 0.42), color: i % 3 ? '#ff8a24' : '#ffd24a', add: true }); }
  }

  sparks(x, y, n, size = 1, color = '#ffe28a', dir = null) {
    for (let i = 0; i < n; i++) { const a = dir === null ? rnd(0, PI * 2) : dir + rnd(-0.9, 0.9); const v = rnd(1.6, 5) * size; this.add('line', x, y, { vx: cos(a) * v, vy: sin(a) * v, g: 5, drag: 2.5, r: rnd(0.1, 0.24) * size, thick: 0.035, life: rnd(0.14, 0.36), color, add: true }); }
  }

  bits(x, y, n, colors, size = 1) {
    for (let i = 0; i < n; i++) { const a = rnd(-PI, 0); const v = rnd(1.4, 4.2) * size; this.add('bit', x, y, { vx: cos(a) * v, vy: sin(a) * v, g: 9, r: rnd(0.035, 0.09) * size, spin: rnd(-14, 14), life: rnd(0.45, 0.9), color: colors[i % colors.length], fade: 0.5, floor: this.floor + rnd(-0.1, 0.3) }); }
  }

  boom(x, y, size, colors) {
    this.fire(x, y, size);
    this.add('ring', x, y, { r: 0.2, grow: 1.15 * size, life: 0.3, color: '#ffe9b0', thick: 0.12 });
    this.smoke(x, y, round(7 * size), size, '#57504e', { wait: 0.05 });
    this.sparks(x, y, round(10 * size), size);
    this.bits(x, y, round(8 * size), colors, size);
  }

  water(x, y, n, size = 1) {
    this.add('ring', x, y, { r: 0.2, grow: 0.95 * size, life: 0.5, color: '#e9fbff', flat: 0.36, thick: 0.08 });
    for (let i = 0; i < n; i++) this.add('drop', x + rnd(-0.3, 0.3) * size, y, { vx: rnd(-1, 1) * size, vy: rnd(-4.2, -1.6) * size, g: 10, r: rnd(0.03, 0.08) * size, life: rnd(0.35, 0.7), color: i % 3 ? '#d9f4ff' : '#7cc7ea' });
  }

  stars(x, y, n, size = 1) { for (let i = 0; i < n; i++) { const a = -PI / 2 + (i - (n - 1) / 2) * 0.7; this.add('star', x, y, { vx: cos(a) * 1.7 * size, vy: sin(a) * 1.7 * size, drag: 2, g: 1.4, r: 0.12 * size, spin: rnd(-5, 5), life: 0.6, color: '#ffd84a' }); } }
}

/** 命中時的效果。(x, y) 是命中點，colors 是碎片的顏色，f 為出手方面對的方向。 */
const HITS = {
  slash(s, x, y, o) { s.sparks(x, y, 14, 1.1, '#ffffff', o.f > 0 ? 0 : PI); s.add('star', x, y, { r: 0.42, grow: 0.3, life: 0.18, points: 4, sharp: 0.18, color: '#ffffff', add: true }); s.bits(x, y, 5, o.colors, 0.8); },
  dust(s, x, y, o) { s.smoke(x, y + 0.3, 9, 1, '#c9b48a'); s.add('star', x, y, { r: 0.36, grow: 0.34, life: 0.2, points: 7, sharp: 0.55, color: '#fff2c4' }); s.bits(x, y, 7, o.colors); },
  punch(s, x, y) { s.add('star', x, y, { r: 0.34, grow: 0.42, life: 0.24, points: 8, sharp: 0.58, color: '#fff2a8' }); s.stars(x, y - 0.3, 4); s.smoke(x, y + 0.4, 5, 0.8, '#d6c39b'); },
  spark(s, x, y, o) { s.sparks(x, y, 12, 1, '#ffd76a'); s.add('puff', x, y, { r: 0.3, grow: 0.3, life: 0.12, color: '#fff3c0', add: true }); s.bits(x, y, 6, o.colors, 0.9); s.smoke(x, y, 4, 0.7); },
  blast(s, x, y, o) { s.boom(x, y, 1, o.colors); },
  big(s, x, y, o) { s.boom(x, y, 1.55, o.colors); s.add('ring', x, y + 0.4, { r: 0.3, grow: 1.4, life: 0.4, color: '#ffd9a0', flat: 0.36, thick: 0.1 }); },
  mine(s, x, y, o) { HITS.big(s, x, y + 0.4, o); s.smoke(x, y + 0.7, 8, 1.2, '#8a7650'); for (let i = 0; i < 12; i++) s.add('bit', x, y + 0.8, { vx: rnd(-1.6, 1.6), vy: rnd(-6, -2.6), g: 10, r: rnd(0.04, 0.1), spin: rnd(-9, 9), life: 0.8, color: '#6c5a3b', fade: 0.5 }); },
  burst(s, x, y, o) { s.boom(x, y + 0.2, 1.1, o.colors); s.water(x, y + 0.7, 22, 1.4); },
  flak(s, x, y, o) { for (let i = 0; i < 4; i++) { const [u, v] = [x + rnd(-0.6, 0.6), y + rnd(-0.6, 0.4)]; s.add('puff', u, v, { r: 0.2, grow: 0.34, life: 0.5, color: '#3d3836', wait: i * 0.045, alpha: 0.9 }); s.add('puff', u, v, { r: 0.16, grow: 0.2, life: 0.14, color: '#ffb63d', wait: i * 0.045, add: true }); } s.bits(x, y, 8, o.colors); },
  fire(s, x, y) { for (let i = 0; i < 26; i++) s.add('puff', x + rnd(-0.45, 0.45), y + rnd(0, 0.75), { vy: rnd(-2.4, -0.9), vx: rnd(-0.3, 0.3), r: rnd(0.12, 0.26), grow: -0.06, life: rnd(0.28, 0.55), color: i % 3 ? '#ff7a1c' : '#ffd24a', wait: rnd(0, 0.3), add: true }); s.smoke(x, y, 6, 1.1, '#4c4543', { wait: 0.2 }); },
  gas(s, x, y) { for (let i = 0; i < 22; i++) s.add('puff', x + rnd(-0.5, 0.5), y + rnd(-0.3, 0.7), { vx: rnd(-0.6, 0.6), vy: rnd(-0.8, 0.1), drag: 1.4, r: 0.2, grow: rnd(0.25, 0.5), life: rnd(0.5, 0.95), color: i % 3 ? '#8fc63a' : '#c5e35a', alpha: 0.7, wait: rnd(0, 0.2) }); for (let i = 0; i < 6; i++) s.add('bubble', x + rnd(-0.4, 0.4), y + rnd(0, 0.5), { vy: rnd(-1.6, -0.8), r: rnd(0.04, 0.1), life: 0.7, color: '#e6ff9a', wait: rnd(0, 0.3) }); },
  zap(s, x, y) { s.add('puff', x, y, { r: 0.5, grow: 0.4, life: 0.2, color: '#bff0ff', add: true }); for (let i = 0; i < 12; i++) { const a = rnd(0, PI * 2); s.add('line', x + cos(a) * 0.3, y + sin(a) * 0.4, { vx: cos(a) * rnd(1, 3), vy: sin(a) * rnd(1, 3), drag: 3, r: 0.22, thick: 0.03, life: rnd(0.15, 0.4), color: '#9fe6ff', wait: rnd(0, 0.2), add: true }); } },
  snap(s, x, y, o) { s.add('star', x, y + 0.2, { r: 0.4, grow: 0.36, life: 0.2, points: 6, sharp: 0.3, color: '#ffffff', add: true }); s.sparks(x, y + 0.2, 14, 1); s.bits(x, y, 8, o.colors); s.stars(x, y - 0.3, 3); },
  nuke(s, x, y, o) {
    s.boom(x, y + 0.2, 1.9, o.colors);
    s.add('ring', x, y + 0.6, { r: 0.4, grow: 1.5, life: 0.6, color: '#ffe3a8', flat: 0.32, thick: 0.16 });
    // 蕈狀雲：直直往上的煙柱，頂端再翻開
    for (let i = 0; i < 16; i++) s.add('puff', x + rnd(-0.12, 0.12), y + 0.7 - i * 0.11, { vy: -0.9, r: 0.18, grow: 0.16, life: 0.75, color: i % 4 ? '#d98a4a' : '#ffcf7a', alpha: 0.95, wait: 0.05 + i * 0.012, fade: 0.8 });
    for (let i = 0; i < 18; i++) { const a = (i / 18) * PI * 2; s.add('puff', x + cos(a) * 0.3, y - 1.0 + sin(a) * 0.14, { vx: cos(a) * 1.1, vy: -0.5 + sin(a) * 0.3, drag: 1.8, r: 0.28, grow: 0.3, life: 0.8, color: i % 3 ? '#c9703a' : '#ffc061', alpha: 0.95, wait: 0.16, fade: 0.8 }); }
  },
};
const HEAVY = { big: 5, mine: 5, nuke: 8, blast: 3, burst: 4, snap: 3, punch: 2 };
const cap = (v) => v[0].toUpperCase() + v.slice(1);

// ── 舞台 ──
/**
 * 播放一場交戰。
 * @param {HTMLCanvasElement} canvas 已經放好位置的畫布
 * @param {object} o
 * @param {number} o.unit 模型一單位等於幾個 CSS 像素
 * @param {{name:string, side:0|1}} o.a 進攻的棋子
 * @param {{name:string, side:0|1}} o.d 防守的棋子
 * @param {number} o.r 結果，同 pieces.js：1 攻方勝、2 守方勝、3 同歸於盡、其餘不分勝負
 * @param {number} [o.speed] 播放速度
 * @param {boolean} [o.loud] 是否播放音效
 * @param {boolean} [o.vague] 音效不能透露棋種
 * @param {boolean} [o.veil] 是否壓暗背後的畫面
 * @param {() => void} [o.onHit] 命中的瞬間
 * @returns {{done:Promise<void>, skip:() => void}}
 */
export function duel(canvas, { unit, a, d, r, speed = 1, loud = true, vague = false, veil: dim = true, onHit = () => {} }) {
  const g = painter();
  const dpr = min(2, devicePixelRatio || 1);
  const [W, H] = SPAN.map((v) => v * unit);
  canvas.width = round(W * dpr);
  canvas.height = round(H * dpr);
  const c = canvas.getContext('2d');
  const U = unit * dpr;
  const fw = round(2 * WIDE * ROOM * U);
  const fh = round(2 * TALL * ROOM * U);
  const ground = GROUND;
  const middle = SPAN[0] / 2;
  const fx = new Sparks();
  const say = (name, at = 0) => { if (loud) sound.battle(name, speed, at); };

  const men = [a, d].map((x) => {
    const st = styleOf(x.name, x.side);
    return { st, side: x.side, m: meshOf(x.name, x.side), at: middle + (x.side ? -APART / 2 : APART / 2), f: x.side ? 1 : -1, colors: [TEAM[x.side], METAL[x.side], '#3a3436'], fired: 0, kick: 0, tip: null, k: 0 };
  });
  const [att, def] = men;
  const dead = [r === 2 || r === 3, r === 1 || r === 3];
  const fair = r > 3; // 不分勝負
  // 時間表（秒）：進場、進攻方先試探、出手、倒下、退場
  const start = 0.17;
  const go = r === 2 ? start + 0.24 : start;
  const STRIKE = 0.62; // 出手動作的長度
  const hit = go + STRIKE * 0.46 + (fair ? 0 : 0.14);
  const end = hit + (fair ? 0.42 : 0.62);
  const flying = []; // 正在飛的砲彈
  let landed = false;
  let shake = 0;

  /** 模型單位的舞台座標；y 往下。 */
  const chest = (x) => [x.at + x.shift, ground - (x.st.air ? 1.0 : x.st.man || x.st.hid ? 0.85 : 0.5)];

  function launch(x, y, t) {
    const { st, f } = x;
    const [tx, ty] = chest(y);
    const n = x.fired++;
    const tip = x.tip?.[n % x.tip.length] || chest(x);
    const goal = [tx + rnd(-0.16, 0.16), ty + rnd(-0.22, 0.22)];
    const send = (kind, len, o = {}) => flying.push({ kind, from: tip, to: goal, at: t, len, side: x.side, ...o });
    const flash = (size) => { fx.add('star', tip[0], tip[1], { r: 0.16 * size, grow: 0.16 * size, life: 0.08, points: 6, sharp: 0.4, color: '#fff0b0', add: true, turn: rnd(0, 1) }); fx.add('puff', tip[0], tip[1], { r: 0.22 * size, grow: 0.12, life: 0.09, color: '#ffb340', add: true }); };
    x.kick = 1;
    switch (st.load) {
      case 'bullet': flash(st.man ? 1 : 1.3); send('bullet', 0.07); fx.add('puff', tip[0], tip[1], { vx: f * 0.6, vy: -0.4, r: 0.07, grow: 0.12, life: 0.3, color: '#b9b2aa', alpha: 0.6 }); if (st.shots > 1) fx.add('bit', tip[0] - f * 0.5, tip[1], { vx: -f * rnd(0.4, 1.4), vy: -2, g: 9, r: 0.03, spin: 12, life: 0.45, color: '#e4b24a' }); break;
      case 'pellets': flash(1.9); for (let i = 0; i < 6; i++) flying.push({ kind: 'bullet', from: tip, to: [goal[0], goal[1] + (i - 2.5) * 0.17], at: t, len: 0.08 }); fx.smoke(tip[0], tip[1], 5, 0.7, '#a59d96'); break;
      case 'shell': flash(1.9); send('shell', 0.12); fx.smoke(tip[0], tip[1], 5, 0.8, '#a59d96', { vx: f * 1.2 }); break;
      case 'arc': flash(2.3); send('shell', 0.2, { lift: 1.0, size: st.boom === 'nuke' ? 1.7 : 1.2 }); fx.smoke(tip[0], tip[1], 8, 1.1, '#a59d96', { vx: f * 1.0 }); fx.add('ring', tip[0], tip[1], { r: 0.1, grow: 0.6, life: 0.25, color: '#ffe9b0' }); break;
      case 'rocket': send('rocket', 0.2, { lift: st.kind === 'CA' ? 1.5 : rnd(0.25, 0.8), size: 1 }); fx.smoke(tip[0], tip[1], 4, 0.7, '#d9d4ce', { vx: -f * 1.1 }); flash(1); break;
      case 'lob': send(st.tool, 0.2, { lift: 0.75 }); if (st.kick) flash(1.2); break;
      case 'flare': flash(1.4); send('flare', 0.18, { lift: 0.5 }); break;
      case 'fall': send('shell', 0.15, { from: [goal[0] - f * 0.8, -0.4], size: 1.1 }); break;
      case 'drop': send('bomb', 0.18, { from: [tip[0] + rnd(-0.1, 0.1), tip[1]], drop: true }); break;
      case 'beam': send('beam', 0.2, { color: st.move === 'sun' ? '#ffd84a' : st.move === 'scan' ? '#7fe3ff' : '#ff6a4a' }); break;
      case 'bolt': send('bolt', 0.2); break;
      case 'wave': send('wave', 0.18); break;
      case 'torpedo': send('torpedo', 0.24, { from: [tip[0], ground - 0.08], to: [tx, ground - 0.1] }); break;
      case 'spray': for (let i = 0; i < 16; i++) fx.add('puff', tip[0], tip[1], { vx: f * rnd(3.6, 6.2), vy: rnd(-0.7, 0.9), drag: 2.2, r: 0.08, grow: rnd(0.2, 0.36), life: rnd(0.3, 0.5), color: i % 3 ? '#9ccc3c' : '#d5ee6a', alpha: 0.75, wait: i * 0.013 }); break;
      default: if (st.boom === 'slash') fx.slash = { t, f, at: goal }; if (st.far > 0.5) fx.smoke(x.at + x.shift - f * 0.3, ground, 5, 0.7, '#c9b48a', { vx: -f * 0.8, under: true });
    }
  }

  function fly(t) {
    for (const p of flying) {
      const q = clamp((t - p.at) / p.len);
      const [x0, y0] = p.from;
      const [x1, y1] = p.to;
      const pos = (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * (p.drop ? k * k : k) - (p.lift || 0) * 4 * k * (1 - k)];
      const [x, y] = pos(q);
      const [px, py] = pos(max(0, q - 0.12));
      const ang = Math.atan2(y - py, x - px);
      const s = p.size || 1;
      c.save();
      if (p.kind === 'bullet') {
        c.globalCompositeOperation = 'lighter'; c.strokeStyle = '#ffe58a'; c.lineCap = 'round'; c.lineWidth = 0.05 * U;
        const [bx, by] = pos(max(0, q - 0.35)); c.beginPath(); c.moveTo(bx * U, by * U); c.lineTo(x * U, y * U); c.stroke();
      } else if (p.kind === 'beam') {
        c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.globalAlpha = sin(PI * clamp(q * 0.9 + 0.1));
        for (const [w, col] of [[0.3, `${p.color}55`], [0.14, p.color], [0.05, '#ffffff']]) { c.strokeStyle = col; c.lineWidth = w * U; c.beginPath(); c.moveTo(x0 * U, y0 * U); const k = min(1, q * 3.2); c.lineTo((x0 + (x1 - x0) * k) * U, (y0 + (y1 - y0) * k) * U); c.stroke(); }
      } else if (p.kind === 'bolt') {
        c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
        for (let b = 0; b < 3; b++) { c.beginPath(); c.moveTo(x0 * U, y0 * U); for (let i = 1; i < 9; i++) c.lineTo((x0 + ((x1 - x0) * i) / 9) * U, (y0 + ((y1 - y0) * i) / 9 + rnd(-0.24, 0.24)) * U); c.lineTo(x1 * U, y1 * U); c.strokeStyle = b ? '#8fdcff' : '#ffffff'; c.lineWidth = (b ? 0.035 : 0.06) * U; c.stroke(); }
      } else if (p.kind === 'wave') {
        c.strokeStyle = p.side ? '#bcd4ff' : '#ffe08a'; c.lineCap = 'round'; c.globalAlpha = 1 - 0.5 * q; c.lineWidth = 0.09 * U;
        const dir = Math.atan2(y1 - y0, x1 - x0); c.beginPath(); c.arc(x * U, y * U, (0.16 + 0.42 * q) * U, dir - 0.9, dir + 0.9); c.stroke();
      } else {
        c.translate(x * U, y * U); c.rotate(ang);
        const L = 0.17 * s * U;
        if (p.kind === 'rocket' || p.kind === 'shell' || p.kind === 'torpedo' || p.kind === 'bomb') {
          c.fillStyle = p.kind === 'torpedo' ? '#56606c' : p.kind === 'rocket' ? '#eeeae2' : '#2f2c30';
          c.beginPath(); c.ellipse(0, 0, L, L * (p.kind === 'bomb' ? 0.5 : 0.36), 0, 0, PI * 2); c.fill();
          c.fillStyle = TEAM[p.side]; c.fillRect(-L, -L * 0.42, L * 0.34, L * 0.84);
          if (p.kind !== 'shell') { c.beginPath(); c.moveTo(L * 1.1, 0); c.lineTo(L * 0.5, -L * 0.32); c.lineTo(L * 0.5, L * 0.32); c.fill(); }
        } else {
          // 丟出去的東西邊飛邊轉
          c.rotate(q * 9); const R = 0.13 * U;
          c.fillStyle = { bomb: '#242126', dynamite: '#d8242f', lantern: '#ff9a2e', stickGrenade: '#7c7440', canister: '#8b8255', vial: '#9be23a', flare: '#ff5b2a', grenadier: '#4c4a3c' }[p.kind] || '#333';
          if (p.kind === 'bomb' || p.kind === 'flare' || p.kind === 'grenadier') { c.beginPath(); c.arc(0, 0, R * (p.kind === 'bomb' ? 1.2 : 0.8), 0, PI * 2); c.fill(); } else c.fillRect(-R, -R * 0.6, R * 2, R * 1.2);
        }
      }
      c.restore();
      if (q < 1) {
        if (p.kind === 'rocket') { fx.add('puff', px, py, { r: 0.09, grow: 0.16, life: 0.35, color: '#e2ddd6', alpha: 0.8 }); fx.add('puff', px, py, { r: 0.1, life: 0.08, color: '#ffa030', add: true }); }
        else if (p.kind === 'shell' && (p.lift || p.size)) fx.add('puff', px, py, { r: 0.07, grow: 0.1, life: 0.22, color: '#8f8781', alpha: 0.6 });
        else if (p.kind === 'flare' || p.kind === 'lantern') fx.add('puff', x, y, { r: 0.13, life: 0.2, color: '#ff8a24', add: true });
        else if (p.kind === 'torpedo') { fx.add('puff', px, py, { r: 0.08, grow: 0.14, life: 0.4, color: '#e9fbff', alpha: 0.8 }); fx.add('bubble', px, py, { vy: -0.7, r: 0.04, life: 0.35, color: '#ffffff' }); }
        else if (p.kind === 'bomb' && !p.drop) fx.sparks(x, y - 0.1, 1, 0.4);
      }
    }
    for (let i = flying.length - 1; i >= 0; i--) {
      const p = flying[i];
      if (t - p.at < p.len) continue;
      flying.splice(i, 1);
      if (!landed || p.kind === 'bullet') fx.sparks(p.to[0], p.to[1], 3, 0.7);
      else if (p.kind === 'rocket' || p.kind === 'shell' || p.drop) fx.fire(p.to[0] + rnd(-0.3, 0.3), p.to[1] + rnd(-0.3, 0.3), 0.7);
    }
  }

  function strikeHome() {
    landed = true;
    onHit();
    men.forEach((x, k) => {
      const foe = men[1 - k];
      if (!dead[k] && !fair) return;
      const [hx, hy] = chest(x);
      const o = { colors: x.colors, f: foe.f };
      if (fair) {
        if (!k) { const mx = (att.at + def.at) / 2; fx.sparks(mx, hy, 18, 1.1); fx.add('star', mx, hy, { r: 0.4, grow: 0.3, life: 0.2, points: 7, sharp: 0.5, color: '#fff2c4' }); fx.smoke(mx, hy + 0.5, 6, 0.9, '#c9b48a'); say('clink'); say('hitDust'); }
        return;
      }
      x.boom = foe.st.boom;
      HITS[foe.st.boom](fx, hx, hy, o);
      shake = max(shake, HEAVY[foe.st.boom] || 1.4);
      say(vague ? 'hitDust' : `hit${cap(foe.st.boom)}`);
      const { st } = x;
      const how = st.sea ? 'sink' : st.air ? 'crash' : st.man && ['big', 'nuke', 'mine', 'burst'].includes(x.boom) ? 'fly' : st.man || st.hid || st.kind === 'FLG' ? 'topple' : 'wreck';
      say(vague ? 'topple' : how, 0.12 / speed);
    });
  }

  function paint(x, k, t) {
    const { st, m } = x;
    const q = (t - go) / STRIKE;
    const acts = !fair && dead[1 - k]; // 這一方出手把對方打倒
    let p;
    let out = { alpha: 1, hurt: 0, x: 0, y: 0, turn: 0, size: 1 };
    if (landed && dead[k]) p = out = fall(m, st, x.boom, clamp((t - hit) / 0.6), t);
    else if (acts) p = attack(m, st, clamp(q), x.kick, t);
    else if (fair || (r === 2 && !k)) p = feint(m, st, fair ? (t - start) / 0.62 : (t - start) / 0.4, t);
    else p = idle(m, st, t, landed && fair ? max(0, 1 - (t - hit) / 0.25) : 0);
    x.shift = p === out ? 0 : (p.x || 0) * (r === 3 ? 0.55 : 1); // 同歸於盡時雙方在中間相遇，不會疊在一起
    // 進場時由小變大跳出來，結束時淡出
    const inn = clamp(t / start);
    const pop = inn < 1 ? 0.35 + 0.75 * inn - 0.1 * inn * inn : 1;
    const size = pop * out.size;
    const alpha = out.alpha * clamp(inn * 1.6) * clamp((end - t) / 0.13);
    const px = x.at + x.shift + out.x;
    const py = ground - out.y;
    const pic = g.draw(m, fw, { act: p.act, room: ROOM, hurt: out.hurt, sink: out.sink, line: 0.016, quick });
    x.tip = tipsOf(m, st).map((tip) => { const [u, v] = g.spot(tip); return [px + ((u - 0.5) * fw * size) / U, py + ((v - BASE) * fh * size) / U]; });
    if (alpha <= 0) return;
    c.save();
    c.globalAlpha = alpha;
    c.translate(px * U, py * U);
    if (out.turn) { c.translate(0, -0.8 * U * size); c.rotate((out.turn * PI) / 180); c.translate(0, 0.8 * U * size); }
    c.drawImage(pic, -fw * 0.5 * size, -fh * BASE * size, fw * size, fh * size);
    c.restore();
  }

  function extras(x, k, t) {
    if (!landed || !dead[k]) return;
    // 沉沒的水花、墜毀的爆炸、殘骸冒的煙
    const q = (t - hit) / 0.6;
    if (x.st.sea && random() < 0.5) { fx.add('bubble', x.at + rnd(-0.6, 0.6), ground - rnd(0, 0.3), { vy: -1, r: rnd(0.03, 0.08), life: 0.4, color: '#ffffff' }); if (!x.wet && q > 0.25) { x.wet = true; fx.water(x.at, ground - 0.15, 18, 1.2); } }
    if (x.st.air) { if (q < 0.55) fx.smoke(...chest(x), 1, 0.7, '#3f3a39'); else if (!x.wet) { x.wet = true; fx.boom(x.at, ground - 0.3, 1.1, x.colors); shake = max(shake, 3); } }
    if (!x.st.man && !x.st.hid && !x.st.sea && !x.st.air && random() < 0.5) fx.smoke(x.at, ground - 0.7, 1, 0.8, '#3f3a39');
    if ((x.st.man || x.st.hid) && !x.wet && q > 0.4 && !['big', 'nuke', 'mine', 'burst'].includes(x.boom)) { x.wet = true; fx.smoke(x.at - x.f * 0.6, ground, 5, 0.8, '#c9b48a', { under: true }); }
  }

  let last = 0;
  let quick = false;
  let slow = 0;
  let first = 0;
  let stop = false;
  let finish;
  const done = new Promise((ok) => { finish = ok; });

  function frame(now) {
    if (stop) return;
    first ||= now - 16;
    const t = min(((now - first) / 1000) * speed, end);
    const dt = min(0.05 * speed, t - last);
    if (now - (frame.was || now) > 48 && ++slow > 2) quick = true; // 畫不快的裝置就省略細緻的陰影
    frame.was = now;
    last = t;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    // 壓暗背後的棋盤，讓雙方跳出來
    const veil = dim ? clamp(t / 0.12) * clamp((end - t) / 0.13) : 0;
    c.save();
    c.translate(middle * U, ground * 0.66 * U);
    c.scale(1, SPAN[1] / SPAN[0]);
    const g0 = c.createRadialGradient(0, 0, 0, 0, 0, middle * U);
    g0.addColorStop(0, `rgba(10, 26, 30, ${0.78 * veil})`); g0.addColorStop(0.62, `rgba(10, 26, 30, ${0.6 * veil})`); g0.addColorStop(1, 'rgba(10, 26, 30, 0)');
    c.fillStyle = g0;
    c.fillRect(-middle * U, -middle * U, middle * 2 * U, middle * 2 * U);
    c.restore();
    shake *= Math.exp(-dt * 9);
    if (shake > 0.2) c.translate(rnd(-shake, shake) * dpr, rnd(-shake, shake) * dpr * 0.7);

    // 出手
    men.forEach((x, k) => {
      if (fair || !dead[1 - k]) return;
      const fire = go + STRIKE * 0.45;
      const gap = min(0.05, 0.3 / x.st.shots);
      if (!x.said && t > fire - (x.st.far ? 0.1 : 0)) { x.said = true; say(vague ? 'rush' : x.st.move); }
      while (x.fired < x.st.shots && t >= fire + x.fired * gap) launch(x, men[1 - k], t);
      x.kick *= Math.exp(-dt * 16);
    });
    if (!landed && t >= hit) strikeHome();
    if (r === 2 && !att.clink && t > start + 0.18) { att.clink = true; fx.sparks((att.at + def.at) / 2 + def.f * -0.35, ground - 0.8, 8, 0.8); say('clink'); }

    fx.step(dt);
    fx.draw(c, U, true);
    // 倒下的畫在後面，免得擋住贏的一方
    const order = dead[0] && !dead[1] ? [0, 1] : [1, 0];
    for (const k of order) { paint(men[k], k, t); extras(men[k], k, t); }
    if (fx.slash) {
      const q = clamp((t - fx.slash.t) / 0.2);
      const [x, y] = fx.slash.at;
      c.save(); c.translate(x * U, y * U); c.scale(fx.slash.f, 1); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - q; c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(-0.75 * U, 0, 0.95 * U, -1.25, -1.25 + 2.5 * min(1, q * 2.2)); c.arc(-0.87 * U, 0, 0.88 * U, -1.25 + 2.5 * min(1, q * 2.2), -1.25, true); c.fill(); c.restore();
      if (q >= 1) fx.slash = null;
    }
    fly(t);
    fx.draw(c, U, false);
    if (t >= end) { halt(); return; }
    requestAnimationFrame(frame);
  }
  function halt() {
    if (stop) return;
    stop = true;
    clearTimeout(guard);
    if (!landed) onHit();
    finish();
  }
  // 切到別的分頁時畫面會停止更新，時間到就直接結束
  const guard = setTimeout(halt, (end / speed) * 1000 + 700);
  men.forEach((x) => { x.shift = 0; });
  requestAnimationFrame(frame);
  return { done, skip: halt };
}

/**
 * 只有特效、沒有棋子的畫面，例如轟炸波及到的那一格。
 * @param {HTMLCanvasElement} canvas
 * @param {object} o
 * @param {number} o.unit 特效的大小
 * @param {[number, number]} o.at 位置（CSS 像素）
 * @param {'blast'|'gas'|'wash'} o.kind
 * @returns {Promise<void>}
 */
export function flare(canvas, { unit, at, kind, speed = 1, loud = true }) {
  const dpr = min(2, devicePixelRatio || 1);
  const { clientWidth: width, clientHeight: height } = canvas;
  canvas.width = round(width * dpr);
  canvas.height = round(height * dpr);
  const c = canvas.getContext('2d');
  const fx = new Sparks(9);
  const [x, y] = at.map((v) => v / unit);
  if (kind === 'wash') fx.water(x, y, 26, 1.3);
  else HITS[kind](fx, x, y, { colors: ['#6c5a3b', '#3a3436'], f: 1 });
  if (loud) sound.battle({ blast: 'hitBlast', gas: 'hitGas', wash: 'sink' }[kind], speed);
  return new Promise((ok) => {
    let was = 0;
    const guard = setTimeout(ok, 1800 / speed);
    const frame = (now) => {
      const dt = min(0.05, (now - (was || now - 16)) / 1000) * speed;
      was = now;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      fx.step(dt);
      fx.draw(c, unit * dpr, true);
      fx.draw(c, unit * dpr, false);
      if (fx.list.length && canvas.isConnected) requestAnimationFrame(frame);
      else { clearTimeout(guard); ok(); }
    };
    requestAnimationFrame(frame);
  });
}
