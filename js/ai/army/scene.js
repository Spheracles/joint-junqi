// 陸軍棋的戰場評估：把一個「只含公開資訊」的局面，轉成威脅、機會與各種特徵。
// 這裡不含任何人物性格；性格在 personas.js 與 brain.js 加權。
import { CELLS, HQS, IS_CAMP, IS_HQ, RAIL, RAYS, ROAD, TRACK } from '../../core/army/board.js';
import { BOTH, COUNT, IS_FIXED, LOSE, PER_SIDE, T, TYPES, VALUE, WIN, clash } from '../../core/army/pieces.js';
import { FAR, marchTo } from './geo.js';

/** 司令陣亡會讓軍旗曝光，所以比子力值再多一些。 */
export const WORTH = Float64Array.from({ length: TYPES }, (_, t) => VALUE[t] + (t === T.CIC ? 10 : 0));
/** 奪得軍旗的分量，換算成子力。 */
export const FLAG = 420;
const worthOfType = (t) => (t === T.FLG ? FLAG : WORTH[t]);

/** 鐵路以外的一步；鐵路上的走法另由 RAYS 列出，兩者不重複。 */
export const STEP = Array.from({ length: CELLS }, (_, i) => ROAD[i].filter((j) => !RAYS[i].some((ray) => ray[0] === j)));

const queue = new Int8Array(CELLS);
const stamp = new Int32Array(CELLS);
let now = 0;

/**
 * 一枚棋子控制的位置：走得到的空位、打得到的敵棋，以及能接應的友軍所在。
 * @param {ArrayLike<number>} at 每個位置的棋子編號
 * @param {boolean} sapper 是否能在鐵路上轉彎
 */
export function cover(at, from, sapper, visit) {
  for (const j of STEP[from]) visit(j, at[j]);
  if (!RAIL[from]) return;
  if (!sapper) {
    for (const ray of RAYS[from]) {
      for (const j of ray) {
        visit(j, at[j]);
        if (at[j] >= 0) break;
      }
    }
    return;
  }
  now++;
  let head = 0;
  let tail = 0;
  queue[tail++] = from;
  stamp[from] = now;
  while (head < tail) {
    for (const j of TRACK[queue[head++]]) {
      if (stamp[j] === now) continue;
      stamp[j] = now;
      visit(j, at[j]);
      if (at[j] < 0) queue[tail++] = j;
    }
  }
}

/** 機率表的摘要：每枚棋子仍可能的棋種、期望子力、不能移動的機率。 */
const digests = new WeakMap();
export function digestOf(P) {
  let d = digests.get(P);
  if (d) return d;
  d = { types: [], worth: new Float64Array(PER_SIDE), fixed: new Float64Array(PER_SIDE) };
  for (let k = 0; k < PER_SIDE; k++) {
    const list = [];
    for (let t = 0; t < TYPES; t++) {
      const p = P[k * TYPES + t];
      if (p < 0.003) continue;
      list.push(t);
      d.worth[k] += p * (t === T.FLG ? 60 : VALUE[t]);
      if (IS_FIXED[t]) d.fixed[k] += p;
    }
    d.types.push(list);
  }
  digests.set(P, d);
  return d;
}

/** 完全不知道身分時的看法：依編制枚數平均分配。 */
const BLANK = Float64Array.from({ length: PER_SIDE * TYPES }, (_, i) => COUNT[i % TYPES] / PER_SIDE);

/** 進攻方棋種 u 主動攻擊某枚棋子的期望得失（只憑進攻方所知）。 */
export function aimOf(P, types, k, u, gone) {
  let v = 0;
  for (const t of types[k]) {
    const r = clash(u, t, gone);
    v += P[k * TYPES + t] * ((r === LOSE ? 0 : worthOfType(t)) - (r === WIN ? 0 : WORTH[u]));
  }
  return v;
}
/** 期望得失換成出手的意願。 */
export const willOf = (aim) => 1 / (1 + Math.exp((2 - aim) / 5));

/** 敵棋距離我方軍旗還有幾步時的危險值。 */
const PERIL = [0, 90, 42, 20, 9, 4, 2];

export class Scene {
  /**
   * @param {object} S 觀察方視角的局面（敵棋身分已遮蔽）
   * @param {Float64Array} P intel.probs() 的結果
   * @param {object} w 權重
   * @param {Float64Array} [foeP] 對手對我方棋子的看法
   */
  constructor(S, P, w, foeP = BLANK) {
    this.S = S;
    this.P = P;
    this.w = w;
    this.gone = S.cfg.mine === 'gone';
    this.me = S.side;
    this.foe = 1 - S.side;
    this.mine = this.me * PER_SIDE;
    this.base = this.foe * PER_SIDE;
    const digest = digestOf(P);
    this.types = digest.types; // 每枚敵棋仍可能的棋種
    this.worth = digest.worth; // 期望子力
    this.fixed = digest.fixed; // 不可移動的機率
    this.foeP = foeP;
    this.guess = digestOf(foeP).types;
    this.myValue = new Float64Array(PER_SIDE * 2);
    this.flagId = -1;
    for (let id = this.mine; id < this.mine + PER_SIDE; id++) {
      const t = S.T[id];
      this.myValue[id] = t === T.FLG ? FLAG : WORTH[t] * (VALUE[t] >= 36 ? w.high ?? 1 : 1);
      if (t === T.FLG) this.flagId = id;
    }
    this.duels = new Array(TYPES * PER_SIDE).fill(null);
    this.menaces = new Float64Array(PER_SIDE * PER_SIDE).fill(NaN);
    this.risk = new Float64Array(PER_SIDE * 2);
    this.kill = new Float64Array(PER_SIDE);
    this.way = new Uint8Array(CELLS);
  }

  p(id, t) { return this.P[(id - this.base) * TYPES + t]; }

  /** 我方棋種 t 進攻敵棋 d 的勝負機率與期望得失。 */
  duel(t, d) {
    const k = d - this.base;
    const at = t * PER_SIDE + k;
    if (this.duels[at]) return this.duels[at];
    const r = { w: 0, l: 0, b: 0, gain: 0, loss: 0, flag: 0 };
    const v = WORTH[t] * (VALUE[t] >= 36 ? this.w.high ?? 1 : 1);
    for (const u of this.types[k]) {
      const p = this.P[k * TYPES + u];
      const res = clash(t, u, this.gone);
      if (res !== LOSE) r.gain += p * worthOfType(u);
      if (res !== WIN) r.loss += p * v;
      if (res === WIN) r.w += p;
      else if (res === BOTH) r.b += p;
      else r.l += p;
      if (u === T.FLG) r.flag += p;
    }
    this.duels[at] = r;
    return r;
  }

  /** 進攻敵棋的淨期望值（含人物對得失的看法）。 */
  attackValue(id, d) {
    const r = this.duel(this.S.T[id], d);
    return this.w.gain * r.gain - this.w.loss * r.loss;
  }

  /** 敵棋 a 下一步攻擊我方棋子 d，我方的期望損失。對手不一定敢出手，也要算進去。 */
  menace(a, d) {
    const k = a - this.base;
    const j = d - this.mine;
    const at = k * PER_SIDE + j;
    if (this.menaces[at] === this.menaces[at]) return this.menaces[at];
    const t = this.S.T[d];
    const v = this.myValue[d];
    let loss = 0;
    for (const u of this.types[k]) {
      if (IS_FIXED[u]) continue;
      const res = clash(u, t, this.gone);
      const net = (res === LOSE ? 0 : v) - (res === WIN ? 0 : res === BOTH ? 0.7 * WORTH[u] : 0.35 * WORTH[u]);
      loss += this.P[k * TYPES + u] * willOf(aimOf(this.foeP, this.guess, j, u, this.gone)) * net;
    }
    this.menaces[at] = Math.max(0, loss);
    return this.menaces[at];
  }

  /** 一步之內的攻守態勢。 */
  assess() {
    const { S, risk, kill, mine, base, w } = this;
    const { at, C } = S;
    risk.fill(0);
    kill.fill(0);
    for (let k = 0; k < PER_SIDE; k++) {
      const from = C[base + k];
      if (from < 0 || this.fixed[k] > 0.97 || IS_HQ[from]) continue;
      const hit = (j, q) => {
        if (q < mine || q >= mine + PER_SIDE || IS_CAMP[j]) return;
        const v = this.menace(base + k, q);
        if (v > risk[q]) risk[q] = v;
      };
      cover(at, from, this.P[k * TYPES + T.ENG] > 0.5, hit);
    }
    let top = 0;
    let next = 0;
    let rest = 0;
    let hot = -1;
    for (let id = mine; id < mine + PER_SIDE; id++) {
      const v = risk[id];
      if (v <= 0 || C[id] < 0) continue;
      if (v > top) {
        rest += next;
        next = top;
        top = v;
        hot = id;
      } else if (v > next) {
        rest += next;
        next = v;
      } else rest += v;
    }
    let best = 0;
    let second = 0;
    for (let id = mine; id < mine + PER_SIDE; id++) {
      const from = C[id];
      const t = S.T[id];
      if (from < 0 || IS_FIXED[t] || IS_HQ[from]) continue;
      // 下一步才輪得到：先扣掉這枚棋子在敵方回合中被解決的可能
      const stay = 1 - Math.min(0.85, risk[id] / (this.myValue[id] + 1));
      let mineBest = 0;
      cover(at, from, t === T.ENG, (j, q) => {
        if (q < base || q >= base + PER_SIDE || IS_CAMP[j]) return;
        const r = this.duel(t, q);
        const e = q - base;
        if (r.w + r.b > kill[e]) kill[e] = r.w + r.b;
        const v = (w.gain * r.gain - w.loss * r.loss) * stay;
        if (v > mineBest) mineBest = v;
      });
      if (mineBest > best) {
        second = best;
        best = mineBest;
      } else if (mineBest > second) second = mineBest;
    }
    return { threat: top + 0.3 * next + 0.1 * rest, chance: best + 0.25 * second, hot, hotV: top, peril: this.peril() };
  }

  /** 我方棋子擋在路上時，敵棋要多花幾步才過得去。 */
  toll = (id) => {
    const t = this.S.T[id];
    if (id < this.mine || id >= this.mine + PER_SIDE) return 1;
    return t === T.MIN ? 4 : t === T.BOM ? 2 : 1 + Math.min(3, VALUE[t] / 14);
  };

  /** 兵臨城下的程度：敵棋離我方軍旗越近、越沒有人能攔下，數值越高。 */
  peril() {
    const { S, base } = this;
    const flag = this.flagId < 0 ? -1 : S.C[this.flagId];
    if (flag < 0) return 0;
    const way = marchTo(S.at, flag, (id) => Math.round(this.toll(id)), this.way);
    let sum = 0;
    for (let k = 0; k < PER_SIDE; k++) {
      const c = S.C[base + k];
      if (c < 0 || IS_HQ[c] || way[c] >= PERIL.length) continue;
      sum += PERIL[way[c]] * (1 - this.fixed[k]) * (1 - 0.85 * this.kill[k]);
    }
    return sum;
  }

  /** 敵方軍旗在兩座大本營的機率。 */
  flagOdds() {
    return HQS[this.foe].map((cell) => {
      const q = this.S.at[cell];
      return { cell, q, p: q >= this.base && q < this.base + PER_SIDE ? this.p(q, T.FLG) : 0 };
    });
  }

  /** 由每個位置走到敵方某座大本營要幾步，擋路的敵棋依身分估計。 */
  marchTo(cell) {
    const { S, base } = this;
    return marchTo(S.at, cell, (id) => {
      if (id < base || id >= base + PER_SIDE) return 1; // 自己人可以讓開
      const k = id - base;
      return Math.round(1 + 2.5 * this.p(id, T.MIN) + Math.min(1.5, this.worth[k] / 24));
    });
  }
}
export { FAR };
