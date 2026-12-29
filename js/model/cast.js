// 棋子與立體模型的對照，以及棋盤上用的小圖。
// 模型只在第一次用到時建立；棋盤上的棋子是事先畫好的小圖，所以上百枚棋子也不會拖慢畫面。

import { MODELS } from './craft.js';
import { BASE_AT, TALL, WIDE, painter } from './gl.js';
import { Kit } from './kit.js';
import { PAINTS } from './paints.js';
import { PEOPLE } from './people.js';

const FIGURES = Object.fromEntries(Object.entries(PEOPLE[0]).map(([key, list]) => [key, list.length]));
const STILL = new Set(['MIN', 'TRP', 'FRT', 'FLG', 'U0']);

/** 裝置能不能畫立體模型。 */
export const able = () => !!painter();

/** 去掉第幾位人物的編號，只留棋子代號。 */
export const kindOf = (name) => (name in FIGURES || !/^[A-Z]+\d$/.test(name) || name[0] === 'U' ? name : name.slice(0, -1));

/**
 * 某種棋子用哪一個模型。
 * @param {object} G 玩法
 * @param {number} t 棋子代碼；尚未公開的敵棋只看得出軍種，一律用同一個蓋著布的模型
 * @param {number} [n] 同一種棋子的第幾枚；有好幾位人物時輪流登場
 */
export function modelOf(G, t, n = 0) {
  if (t >= G.TYPES) return `U${G.BRANCH[t]}`;
  let { key } = G.PIECES[t];
  if (G.key === 'army' && key === 'COR') key = 'LTG'; // 陸軍棋的「軍長」用軍長的圖，不是兵團司令
  const i = n % (FIGURES[key] || 1);
  return i ? key + i : key;
}

/** 紅軍朝左、藍軍朝右，和美術圖一樣；人物只微微側身，車船飛機轉得多一些。 */
export const turnOf = (name, side) => (kindOf(name) in FIGURES || STILL.has(name) ? 24 : 40) * (side ? 1 : -1);

// ── 模型 ──
const KEEP = 26; // 顯示卡裡最多留幾個模型
const made = new Map();

/** 取得可以直接畫的模型；很久沒用的會收掉，需要時再重建。 */
export function meshOf(name, side) {
  const g = painter();
  const key = `${name}|${side}`;
  let m = made.get(key);
  if (!m || (m.home && (m.home !== g || !m.vao))) {
    const k = new Kit(PAINTS[side]);
    MODELS[name](k, side);
    m = k.done();
  }
  made.delete(key);
  made.set(key, m); // 移到最後，代表最近用過
  if (made.size > KEEP) {
    const [old, x] = made.entries().next().value;
    made.delete(old);
    g?.free(x);
  }
  return m;
}

// ── 小圖 ──
const RATIO = TALL / WIDE;
// 棋盤上越小的棋子，描邊相對要越粗，輪廓才看得清楚：[最多用到多寬, 原圖的寬, 描邊]
const TIERS = [[72, 192, 0.03], [170, 256, 0.018], [Infinity, 512, 0.012]];
const masters = new Map();
const sprites = new Map();

const blank = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function master(name, side, tier) {
  const key = `${name}|${side}|${tier}`;
  let c = masters.get(key);
  if (!c) {
    const [, w, line] = TIERS[tier];
    const from = painter().draw(meshOf(name, side), w * 2, { line, act: { root: [0, 0, 0, 0, turnOf(name, side), 0] } });
    c = blank(w, Math.round(w * RATIO));
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(from, 0, 0, c.width, c.height);
    masters.set(key, c);
  }
  return c;
}

/** 一次最多縮一半，細節才不會變成雜點。 */
function shrink(c, w) {
  const h = Math.round(w * RATIO);
  let at = c;
  while (at.width > w * 2) {
    const half = blank(Math.ceil(at.width / 2), Math.ceil(at.height / 2));
    half.getContext('2d').drawImage(at, 0, 0, half.width, half.height);
    at = half;
  }
  const out = blank(w, h);
  const x = out.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(at, 0, 0, w, h);
  return out;
}

function sprite(name, side, w) {
  const key = `${name}|${side}|${w}`;
  let c = sprites.get(key);
  if (!c) {
    if (sprites.size > 400) sprites.clear();
    c = shrink(master(name, side, TIERS.findIndex(([most]) => w <= most)), w);
    sprites.set(key, c);
  }
  return c;
}

const jobs = [];
let busy = false;
/** 一次只做一個模型，做完先讓畫面更新，再做下一個。 */
function work() {
  const job = jobs.shift();
  if (!job) { busy = false; return; }
  job();
  setTimeout(work, 0);
}

/**
 * 把某個模型畫進畫布；第一次用到的模型要先建立，完成後才呼叫 done。
 * @param {HTMLCanvasElement} canvas
 * @param {number} w 寬，以實際像素計
 */
export function paint(canvas, name, side, w, done = () => {}) {
  const key = `${name}|${side}|${w}`;
  if (canvas.shows === key) return;
  canvas.shows = key;
  const put = () => {
    if (canvas.shows !== key) return; // 等待時已經換成別的樣子
    let c;
    try { c = sprite(name, side, w); } catch (e) { console.warn(e); canvas.shows = ''; return; }
    canvas.width = c.width;
    canvas.height = c.height;
    canvas.getContext('2d').drawImage(c, 0, 0);
    done();
  };
  if (sprites.has(key)) { put(); return; }
  jobs.push(put);
  if (!busy) { busy = true; setTimeout(work, 0); }
}

/** 畫一張較大的靜態圖，畫完就不再保留；給美術圖鑑用，才不會佔用大量記憶體。 */
export function still(canvas, name, side, w, done = () => {}) {
  jobs.push(() => {
    if (!canvas.isConnected) return;
    let c;
    try { c = shrink(painter().draw(meshOf(name, side), w * 2, { line: 0.012, floor: false, act: { root: [0, 0, 0, 0, turnOf(name, side), 0] } }), w); } catch (e) { console.warn(e); return; }
    canvas.width = c.width;
    canvas.height = c.height;
    const x = canvas.getContext('2d');
    // 影子只畫底座下方的一圈，才不會在畫面邊緣被切斷
    x.save();
    x.translate(w * 0.53, c.height * (BASE_AT + 0.02));
    x.scale(1, 0.46);
    const g = x.createRadialGradient(0, 0, w * 0.2, 0, 0, w * 0.46);
    g.addColorStop(0, 'rgba(20, 30, 40, .5)');
    g.addColorStop(1, 'rgba(20, 30, 40, 0)');
    x.fillStyle = g;
    x.fillRect(-w, -w, w * 2, w * 2);
    x.restore();
    x.drawImage(c, 0, 0);
    done();
  });
  if (!busy) { busy = true; setTimeout(work, 0); }
}

/** 小圖的寬度取整到 8 的倍數，縮放時才不必每次重畫。 */
export const pixels = (css) => Math.max(16, Math.ceil((css * Math.min(3, devicePixelRatio || 1)) / 8) * 8);
