// 陸軍棋的大腦：列舉走法 → 計算共同特徵 → 套用人物權重與五個心智模型 → 推演驗證 → 排序。
// 介面與 ../brain.js（陸海空全域）相同，主機、幕僚與勝算計算不必分辨玩法。
import {
  CELLS, FRONT, IS_CAMP, IS_HQ, RAIL, ROAD, colOf, depthOf, landOf, rowOf,
} from '../../core/army/board.js';
import { PER_SIDE, T, TYPES, VALUE } from '../../core/army/pieces.js';
import { allActions, isStraight, sideOf } from '../../core/army/rules.js';
import { Scene } from './scene.js';
import { DEFEND, DESIRE, deepen } from './deep.js';
import { makeFormation } from './formation.js';
import { mulberry } from '../random.js';

/** 不帶性格的基準權重。人物在此之上增減。 */
export const BASE_W = {
  gain: 1, // 看重吃子
  loss: 1, // 捨不得失子
  high: 1.1, // 司令、軍長、師長的額外身價
  info: 1, // 看重情報
  adv: 1, // 往敵方大本營推進
  focus: 0.6, // 集中於單一主攻方向
  guard: 1, // 護旗
  risk: 0.85, // 在意敵方下一步的威脅
  chance: 0.5, // 在意己方下一步的機會
  site: 1, // 占領行營
  support: 0.5, // 喜歡友軍相互支援
  noise: 0.35, // 隨機性，避免每局雷同
};

const PULL = 26;
const DECAY = Float64Array.from({ length: 100 }, (_, d) => 0.76 ** d);

/** 由大量佈陣樣本統計「某種棋子常放在哪裡」，作為 AI 的開局常識。 */
let priorCache = null;
export function openingPrior(styles = [{}]) {
  if (priorCache) return priorCache;
  const N = 660;
  const table = new Float32Array(TYPES * CELLS);
  const rand = mulberry(20261227);
  for (let n = 0; n < N; n++) {
    const str = makeFormation(styles[n % styles.length], rand);
    for (let k = 0; k < str.length; k++) if (str[k] !== '.') table[parseInt(str[k], 36) * CELLS + k] += 6 / N;
  }
  priorCache = table;
  return table;
}
/** 由 Worker 算好的常識表直接沿用，主執行緒不必重算。 */
export const usePrior = (table) => { priorCache = table; };

export class Brain {
  /**
   * @param {object} persona 人物設定（weights、models、style）
   * @param {number} seed 亂數種子
   */
  constructor(persona = {}, seed = 1) {
    this.persona = persona;
    this.w = { ...BASE_W, ...(persona.weights || {}) };
    this.models = persona.models || [];
    this.rand = mulberry(seed);
    this.axis = 0; // 主攻方向，以棋盤欄位計：+1 往 E 欄、−1 往 A 欄
    this.trail = []; // 最近的己方移動，避免來回踱步
    this.mood = 0; // 近期交戰的順逆：正為順勢
    this.wins = new Map(); // 各棋子的戰功
    this.lastPiece = -1;
  }

  /** 由公開事件更新士氣與戰功。side 為本方。 */
  feel(ev, side) {
    for (const v of ev) {
      if (v.e === 'turn') this.mood *= 0.93;
      if (v.e !== 'fight') continue;
      const mine = sideOf(v.a) === side;
      const swing = v.r === 1 ? 1 : v.r === 2 ? -1 : 0;
      this.mood = Math.max(-3, Math.min(3, this.mood + (mine ? swing : -swing)));
      if (mine ? v.r === 1 : v.r === 2) {
        const id = mine ? v.a : v.d;
        this.wins.set(id, (this.wins.get(id) || 0) + 1);
      }
    }
  }

  /** 讓大腦記住實際執行的行動（自己下的，或玩家採納的）。 */
  note(S, a) {
    if (a.k !== 'mv') return;
    this.lastPiece = a.p;
    this.trail.push([a.p, S.C[a.p], a.to, S.ply]);
    if (this.trail.length > 16) this.trail.shift();
  }

  /** 建立本次思考的共同背景。 */
  prepare(S, intel, prior, given = null, foeP = undefined) {
    const P = given || intel.probs(prior);
    const sc = new Scene(S, P, this.w, foeP);
    this.S = S;
    this.sc = sc;
    this.intel = intel;
    this.infoMemo = new Map();
    this.chooseAxis(S);
    this.flagOdds = sc.flagOdds();
    this.base0 = sc.assess();
    this.risk0 = Float64Array.from(sc.risk);
    this.flagCell = sc.flagId >= 0 ? S.C[sc.flagId] : -1;
    this.home = Uint8Array.from(sc.way); // 每個位置離我方軍旗幾步
    // 每個位置往敵方軍旗推進的價值
    this.pull = new Float64Array(CELLS);
    this.goals = this.flagOdds.filter((o) => o.p > 0.02).map((o) => ({ ...o, way: sc.marchTo(o.cell) }));
    for (const g of this.goals) {
      const lean = Math.sign(colOf(g.cell) - 2) === this.axis ? 1 + 0.25 * this.w.focus : 1 - 0.15 * this.w.focus;
      for (let c = 0; c < CELLS; c++) this.pull[c] += PULL * g.p * lean * DECAY[g.way[c]];
    }
    // 久無戰事就逐步加壓；子力佔優時也更敢推進，避免雙方在前線對峙到底
    const quiet = Math.max(0, (S.ply - S.lastCap) / 2 - 3);
    const [own, opp] = this.force();
    const lead = (own - opp) / Math.max(own, opp, 1);
    const press = this.w.press ?? 1;
    this.push = 1 + press * (0.14 * Math.min(16, quiet) + 1.2 * Math.max(0, lead));
    this.dare = 1 / (1 + press * (0.05 * Math.min(16, quiet) + 0.5 * Math.max(0, lead)));
    this.ctx = this.situation(own, opp, lead);
  }

  /** 雙方子力：己方照實計算，敵方以機率估計。 */
  force() {
    const { S, sc } = this;
    let own = 0;
    let opp = 0;
    for (let id = 0; id < PER_SIDE * 2; id++) {
      if (S.C[id] < 0) continue;
      if (sideOf(id) === S.side) own += S.T[id] === T.FLG ? 0 : VALUE[S.T[id]];
      else opp += sc.worth[id - sc.base];
    }
    return [own, opp - 60]; // 軍旗在 worth 裡以 60 計
  }

  /** 主攻方向：人物偏好（以自己的左右計）加上大棋目前所在的一側。 */
  chooseAxis(S) {
    if (this.axis) return;
    const flip = S.side ? -1 : 1;
    let sum = (this.persona.style?.axis ?? 0) * flip * 4 + (this.rand() - 0.5) * 3;
    const base = S.side * PER_SIDE;
    for (let id = base; id < base + PER_SIDE; id++) {
      if (S.C[id] >= 0 && VALUE[S.T[id]] >= 26 && S.T[id] <= T.BRG) sum += (colOf(S.C[id]) - 2) * 0.6;
    }
    this.axis = sum >= 0 ? 1 : -1;
  }

  /** 局勢摘要：供心智模型判斷是否啟動，也供幕僚開口時引用。 */
  situation(mine, theirs, lead) {
    const { S, sc } = this;
    let known = 0;
    let alive = 0;
    for (let k = 0; k < PER_SIDE; k++) {
      if (S.C[sc.base + k] < 0) continue;
      alive++;
      if (sc.types[k].length <= 2) known++;
    }
    return {
      ply: S.ply,
      round: (S.ply >> 1) + 1,
      opening: S.ply < 24,
      late: mine + theirs < 420,
      mine, theirs, lead,
      known: alive ? known / alive : 1, // 已掌握身分的敵棋比例
      siege: this.base0.peril / 40,
      threat: this.base0.threat,
      chance: this.base0.chance,
      hot: this.base0.hot,
      hotV: this.base0.hotV,
      topFlag: Math.max(...this.flagOdds.map((o) => o.p), 0),
      mood: this.mood,
      quiet: Math.max(0, (S.ply - S.lastCap) / 2),
    };
  }

  // ── 位置價值 ──
  advance(cell, t) { return IS_HQ[cell] ? 0 : this.pull[cell] * DESIRE[t] * this.w.adv; }

  guardWorth(cell, t) {
    if (this.base0.peril < 3 || this.flagCell < 0) return 0;
    return this.w.guard * 14 * Math.min(1.6, this.base0.peril / 30) * DEFEND[t] * 0.62 ** this.home[cell];
  }

  /** 行營：敵棋打不到，前進後退都方便；越靠近敵方大本營越好用。 */
  campWorth(cell) {
    if (!IS_CAMP[cell]) return 0;
    return landOf(cell) === this.S.side ? 0.9 : depthOf(cell) === 2 ? 4 : 2.6;
  }

  /** 摸清一枚敵棋身分的情報價值。 */
  infoWorth(q) {
    let v = this.infoMemo.get(q);
    if (v === undefined) {
      const { sc } = this;
      const k = q - sc.base;
      let h = 0;
      for (const t of sc.types[k]) {
        const p = sc.P[k * TYPES + t];
        h -= p * Math.log(p);
      }
      const pf = sc.p(q, T.FLG);
      v = (3 + 0.14 * sc.worth[k]) * Math.min(1, h / 2.2) + 40 * pf * (1 - pf);
      this.infoMemo.set(q, v);
    }
    return v;
  }

  /** 計算一個行動的全部特徵。lite 只算交戰機率與得失。 */
  features(a, lite = false) {
    const { S, sc } = this;
    const id = a.p;
    const t = S.T[id];
    const from = S.C[id];
    const { to } = a;
    const q = S.at[to];
    const dc = Math.abs(colOf(to) - colOf(from));
    const dr = Math.abs(rowOf(to) - rowOf(from));
    const f = {
      a, id, t, from, to, b: 0, v: sc.myValue[id], kind: q >= 0 ? 'attack' : 'move',
      pw: 0, pl: 0, pb: 0, pn: 0, gain: 0, loss: 0, flag: 0, target: q,
      info: 0, adv: 0, grd: 0, site: 0, dThreat: 0, dChance: 0, exposed: 0, special: 0,
      support: 0, foes: 0, steps: Math.max(dc, dr), rail: 0, guards: 0, trap: 0, known: 0, turn: 0,
      wins: this.wins.get(id) || 0,
      fresh: this.trail.some(([p, , , ply]) => p === id && S.ply - ply <= 8) ? 0 : 1,
      again: this.lastPiece === id ? 1 : 0,
    };
    let p = 1;
    if (q >= 0) {
      const r = sc.duel(t, q);
      f.pw = r.w; f.pl = r.l; f.pb = r.b;
      f.gain = r.gain; f.loss = r.loss; f.flag = r.flag;
      p = r.w;
    }
    if (lite) return f;
    f.rail = RAIL[from] && RAIL[to] && f.steps + (dc && dr ? 1 : 0) >= 2 ? 1 : 0;
    f.turn = isStraight(S, from, to) ? 0 : 1;
    f.adv = p * (this.advance(to, t) - this.advance(from, t));
    f.grd = p * (this.guardWorth(to, t) - this.guardWorth(from, t));
    f.site = this.w.site * p * (this.campWorth(to) - 0.7 * this.campWorth(from));
    if (IS_HQ[to]) f.special -= p * 0.5 * VALUE[t]; // 進了大本營就不能再動；奪到軍旗則棋局已經結束
    if (q >= 0) {
      const k = q - sc.base;
      f.info = 0.45 * this.infoWorth(q);
      f.known = 1 / sc.types[k].length;
      f.trap = sc.p(q, T.MIN);
    }
    // 鐵路上轉彎會讓對手看出這是工兵
    if (f.turn && this.sc.foeP[(id - sc.mine) * TYPES + T.ENG] < 0.9) f.special -= f.trap > 0.4 ? 0.5 : 3;
    for (const j of ROAD[to]) {
      const o = S.at[j];
      if (o < 0 || o === id) continue;
      if (sideOf(o) === S.side) f.support += DESIRE[S.T[o]] ? 1 : 0.3;
      else if (q >= 0) f.guards++;
      else f.foes++;
    }
    return f;
  }

  /** 假設行動後的攻守變化：依勝、敗、同歸分別推演再加權。 */
  consequence(f) {
    const { S, sc } = this;
    const { id, from, to, target: q } = f;
    const eval1 = (alive, foeGone) => {
      if (foeGone) {
        S.at[to] = -1;
        S.C[q] = -1;
      }
      S.at[from] = -1;
      S.C[id] = alive ? to : -1;
      if (alive) S.at[to] = id;
      const r = sc.assess();
      const own = alive ? sc.risk[id] : 0;
      S.at[to] = q;
      S.C[id] = from;
      S.at[from] = id;
      if (foeGone) S.C[q] = to;
      return [r.threat - this.base0.threat + this.w.guard * (r.peril - this.base0.peril), r.chance - this.base0.chance, own];
    };
    const parts = q < 0 ? [[1, true, false]] : [[f.pw, true, true], [f.pl, false, false], [f.pb, false, true]];
    let sum = 0;
    for (const [p, alive, gone] of parts) {
      if (p < 0.02) continue;
      const [dt, dc, own] = eval1(alive, gone);
      f.dThreat += p * dt;
      f.dChance += p * dc;
      f.exposed += p * own;
      sum += p;
    }
    if (sum > 0) {
      f.dThreat /= sum;
      f.dChance /= sum;
      f.exposed /= sum;
    }
  }

  /** 基準分：不含心智模型。 */
  plain(f) {
    const { w, S } = this;
    let s = w.gain * f.gain - w.loss * f.loss;
    s += w.info * f.info + f.adv * this.push + f.grd + f.site + f.special;
    s += w.chance * Math.max(-120, Math.min(120, f.dChance))
      - w.risk * (f.dThreat > 0 ? this.dare : 1) * Math.max(-300, Math.min(300, f.dThreat));
    s += w.support * 0.4 * Math.min(4, f.support);
    // 不要原地踱步
    if (f.kind === 'move') {
      for (const [p, src, , ply] of this.trail) {
        if (p === f.id && f.to === src && S.ply - ply <= 16) s -= 3.5;
      }
    }
    return s;
  }

  /** 心智模型加權：回傳加分，並記下貢獻最大的模型。 */
  mind(f) {
    let sum = 0;
    let top = 0.15;
    f.model = -1;
    f.minds = this.models.map((m, i) => {
      const g = m.when ? m.when(this.ctx, this) : 1;
      const v = g ? g * m.score(f, this.ctx, this) : 0;
      sum += v;
      if (v > top) {
        top = v;
        f.model = i;
      }
      return v;
    });
    return sum;
  }

  // ── 供心智模型使用的判斷 ──
  /** 是否在主攻的一側往前推進（依前進幅度略增）。 */
  towardAxis(f) {
    if (f.adv <= 0) return 0;
    return (colOf(f.to) - 2) * this.axis > 0 ? Math.min(1.5, 0.6 + f.adv / 5) : 0;
  }

  /** 走左右兩側的邊線推進。 */
  fromEdge(f) {
    const c = colOf(f.to);
    return f.adv > 0 && (c === 0 || c === 4) ? Math.min(1.4, 0.5 + f.adv / 5) : 0;
  }

  /** 占住中路：C 欄的渡口與兩側行營。 */
  center(f) {
    if (f.kind === 'attack') return colOf(f.to) === 2 ? 0.6 * f.pw : 0;
    return f.adv > 0 && colOf(f.to) === 2 && depthOf(f.to) >= 3 ? 1 : 0;
  }

  /** 逼近敵方大本營而自身安全。 */
  nearFlag(f) {
    if (f.exposed > 0.3 * f.v) return 0;
    const d = (c) => Math.min(...this.goals.map((g) => g.way[c]), 9);
    return d(f.to) <= 3 && d(f.to) < d(f.from) ? 1 : 0;
  }

  /** 先處理離己方最近的目標。 */
  nearestFirst(f) {
    if (f.adv <= 0 && f.kind !== 'attack') return 0;
    const row = rowOf(f.to);
    const depth = this.S.side ? 11 - row : row; // 離自己底線幾列
    return f.kind === 'attack' ? f.pw * (depth <= FRONT + 1 ? 1 : 0.4) : Math.max(0, 0.9 - depth * 0.08);
  }

  /**
   * 排出所有行動的優先順序。
   * @param {object} S 己方視角局面（敵棋身分已遮蔽）
   * @param {Intel} intel 己方情報
   * @param {{prior?:Float32Array, foeP?:Float64Array}} opt
   */
  rank(S, intel, opt = {}) {
    this.prepare(S, intel, opt.prior, null, opt.foeP);
    const list = allActions(S).map((a) => this.features(a));
    for (const f of list) {
      this.consequence(f);
      f.score = this.plain(f) + this.mind(f) + this.w.noise * (this.rand() - 0.5) * 2;
    }
    return list.sort((x, y) => y.score - x.score);
  }

  /** 決定下一步。 */
  decide(S, intel, opt = {}) {
    const ranked = this.rank(S, intel, opt);
    if (opt.ms > 0 && ranked.length > 1) {
      deepen({ brain: this, S, intel, foeP: opt.foeP, ranked, ...opt.deep, ms: opt.ms });
    }
    const best = ranked[0];
    return { a: best ? best.a : { k: 'time' }, best, ranked };
  }
}
