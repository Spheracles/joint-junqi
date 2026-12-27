// AI 大腦：列舉合法行動 → 計算共同特徵 → 套用人物權重與五個心智模型 → 前瞻驗證 → 排序。
// 幕僚建議與電腦對手走同一條路，差別只在於誰來按下確認。

import {
  CELLS, FACILITIES, FAC_AT, IS_CITY, NEAR8, RAIL, cheb, cellOf, colOf, isLand,
  isSea, rowOf,
} from '../core/board.js';
import {
  AIR, ARMY, NAVY, BRANCH, IS_FIXED, IS_INF, PER_SIDE, T, TYPES, VALUE,
} from '../core/pieces.js';
import {
  HOME, allActions, depotOf, flightPath, isCoast, missilePath, sideOf,
} from '../core/rules.js';
import { Scene, landTurns, seaTurns, shipTurns } from './scene.js';
import { makeFormation } from './formation.js';
import { deepen } from './deep.js';
import { mulberry } from './random.js';

export { mulberry };

/** 不帶性格的基準權重。人物在此之上增減。 */
export const BASE_W = {
  gain: 1, // 看重吃子
  loss: 1, // 捨不得失子
  high: 1.15, // 高階指揮官的額外身價
  info: 1, // 看重情報
  adv: 1, // 往目標推進
  focus: 0.6, // 集中於單一主攻方向
  guard: 1, // 護旗
  risk: 0.85, // 在意敵方下一步的威脅
  chance: 0.5, // 在意己方下一步的機會
  site: 1, // 佔領要點
  navy: 1, // 海軍積極度
  air: 1, // 空軍積極度
  support: 0.5, // 喜歡友軍相互支援
  noise: 0.35, // 隨機性，避免每局雷同
};

const DESIRE = new Float64Array(TYPES);
const setDesire = (o) => Object.entries(o).forEach(([k, v]) => { DESIRE[T[k]] = v; });
setDesire({
  CIC: 0.05, COR: 0.7, LTG: 0.9, DIV: 0.95, BRG: 0.9, REG: 0.8, BAT: 0.7, COM: 0.7, PLT: 0.75, RIF: 0.4,
  MEC: 0.85, ARM: 0.5, CHM: 0.12, SIG: 0.3, ENG: 0.75, MG: 0.7, TK: 1, ART: 0.85, AA: 0.2, MSL: 0.25, ATM: 0.95,
  BOM: 0.6, GAS: 0.6, BB: 1, CA: 0.95, GB: 0.7, DD: 0.8, SS: 0.8,
});
const DEFEND = new Float64Array(TYPES);
const setDefend = (o) => Object.entries(o).forEach(([k, v]) => { DEFEND[T[k]] = v; });
setDefend({
  CIC: 0.7, COR: 1, LTG: 1, DIV: 0.9, BRG: 0.8, REG: 0.7, BAT: 0.5, COM: 0.4, PLT: 0.3, RIF: 0.5, MEC: 0.5,
  ARM: 0.7, CHM: 0.3, SIG: 0.1, ENG: 0.2, MG: 0.9, TK: 1, ART: 0.9, AA: 0.5, MSL: 0.2, ATM: 1, BOM: 0.9, GAS: 0.8,
});

/** 樞紐：航線交會點、兩座鐵橋中段、四座錨點、兩座兵站。 */
const HUBS = ['I9', 'I17', 'I1', 'G12', 'G6', 'K12', 'K6', 'E9', 'M9'].map(cellOf);
const DECAY = 0.82;
const NORTH = [cellOf('G17'), cellOf('K17')];
const SOUTH = [cellOf('G1'), cellOf('K1')];

/** 由大量佈陣樣本統計「某種棋子常放在哪裡」，作為 AI 的開局常識。 */
let priorCache = null;
export function openingPrior(styles = [{}]) {
  if (priorCache) return priorCache;
  const N = 220;
  const table = new Float32Array(TYPES * CELLS);
  const rand = mulberry(20261227);
  for (let n = 0; n < N; n++) {
    const str = makeFormation(styles[n % styles.length], rand);
    for (let k = 0; k < str.length; k++) {
      if (str[k] !== '.') table[parseInt(str[k], 36) * CELLS + HOME[k]] += 6 / N;
    }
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
    this.axis = 0; // +1 北橋、−1 南橋
    this.trail = []; // 最近的己方移動，避免來回踱步
    this.mood = 0; // 近期交戰的順逆：正為順勢
    this.wins = new Map(); // 各棋子的戰功
    this.lastPiece = -1;
  }

  /** 由公開事件更新士氣與戰功。side 為本方。 */
  feel(ev, side) {
    for (const v of ev) {
      if (v.e === 'turn') this.mood *= 0.9;
      if (v.e !== 'fight') continue;
      const mine = sideOf(v.a) === side;
      const swing = v.r === 1 ? 1 : v.r === 2 ? -1 : 0;
      this.mood = Math.max(-3, Math.min(3, this.mood + (mine ? swing : -swing)));
      if (mine && v.r === 1) this.wins.set(v.a, (this.wins.get(v.a) || 0) + 1);
    }
  }

  /** 讓大腦記住實際執行的行動（自己下的，或玩家採納的）。 */
  note(S, a) {
    if (a.p >= 0) this.lastPiece = a.p;
    if (a.k === 'mv' || a.k === 'fly') {
      this.trail.push([a.p, S.C[a.p], a.to, S.ply]);
      if (this.trail.length > 24) this.trail.shift();
    }
  }

  /** 建立本次思考的共同背景。 */
  prepare(S, intel, prior, given = null) {
    const P = given || intel.probs(prior);
    const sc = new Scene(S, P, this.w);
    this.S = S;
    this.sc = sc;
    this.infoMemo = new Map();
    this.intel = intel;
    const me = S.side;
    const foe = 1 - me;
    this.chooseAxis(S, me);
    // ── 目標與權重 ──
    const goals = [];
    const odds = sc.flagOdds();
    this.flagOdds = odds;
    const axisFit = (cell) => {
      const r = rowOf(cell);
      const lean = r > 9 ? 1 : r < 7 ? -1 : 0;
      return 1 + this.w.focus * (lean === this.axis ? 0.6 : lean === 0 ? 0 : -0.45);
    };
    for (const f of FACILITIES) {
      const held = S.ctl[f.id];
      let g = 0;
      if (f.side === foe && held !== me) {
        if (f.kind === 'city') {
          const o = odds.find((x) => x.cell === f.cell);
          g = 9 + 75 * o.p;
        } else if (f.kind === 'depot') g = 15;
        else if (f.kind === 'airbase') g = 5;
        else if (f.kind === 'camp') g = 2;
        else g = 9;
        g *= axisFit(f.cell);
      } else if (f.side === me && held !== me) {
        g = f.kind === 'depot' ? 26 : f.kind === 'city' ? 16 : f.kind === 'airbase' ? 9 : f.kind === 'anchor' ? 12 : 3;
      }
      if (g > 0) goals.push({ f, cell: f.cell, g: g * (f.kind === 'city' && f.side === foe ? 1 : this.w.site), kind: f.kind });
    }
    this.landGoals = goals.filter((x) => x.kind !== 'anchor');
    this.seaGoals = goals.filter((x) => x.kind === 'anchor');
    // 久無戰事就逐步加壓；子力佔優時也更敢推進，避免雙方在橋頭對峙到底
    const quiet = Math.max(0, (S.ply - S.lastCap) / 2 - 3);
    let own = 0;
    let opp = 0;
    for (let id = 0; id < PER_SIDE * 2; id++) {
      if (S.C[id] < 0) continue;
      if (sideOf(id) === me) own += S.T[id] === T.FLG ? 0 : VALUE[S.T[id]];
      else opp += sc.worth[id - sc.base];
    }
    const lead = (own - opp) / Math.max(own, opp, 1);
    const press = this.w.press ?? 1;
    this.push = 1 + press * (0.16 * Math.min(14, quiet) + 1.2 * Math.max(0, lead));
    this.dare = 1 / (1 + press * (0.1 * Math.min(14, quiet) + 0.5 * Math.max(0, lead)));
    this.siege = sc.siege();
    this.flagCell = sc.flagId >= 0 ? S.C[sc.flagId] : -1;
    this.base0 = sc.assess();
    this.risk0 = Float64Array.from(sc.risk);
    this.ctx = this.situation(S, sc);
  }

  chooseAxis(S, me) {
    if (this.axis) return;
    const lean = this.persona.style?.axis ?? 0;
    let sum = lean * 4 + (this.rand() - 0.5) * 3;
    const base = me * PER_SIDE;
    const n = me ? NORTH[1] : NORTH[0];
    const s = me ? SOUTH[1] : SOUTH[0];
    for (let id = base; id < base + PER_SIDE; id++) {
      const t = S.T[id];
      if (S.C[id] < 0 || BRANCH[t] !== ARMY || IS_FIXED[t] || t === T.CIC) continue;
      sum += DESIRE[t] * (0.8 ** landTurns(S.C[id], n) - 0.8 ** landTurns(S.C[id], s));
    }
    this.axis = sum >= 0 ? 1 : -1;
  }

  /** 局勢摘要：供心智模型判斷是否啟動，也供幕僚開口時引用。 */
  situation(S, sc) {
    let mine = 0;
    let theirs = 0;
    let known = 0;
    let alive = 0;
    const air = [0, 0];
    const sea = [0, 0];
    for (let id = 0; id < PER_SIDE * 2; id++) {
      if (S.C[id] < 0) continue;
      const own = sideOf(id) === S.side;
      const b = BRANCH[S.T[id]];
      if (b === AIR) air[own ? 0 : 1]++;
      if (b === NAVY) sea[own ? 0 : 1]++;
      if (own) mine += S.T[id] === T.FLG ? 0 : VALUE[S.T[id]];
      else {
        theirs += sc.worth[id - sc.base];
        alive++;
        if (sc.types[id - sc.base].length <= 2) known++;
      }
    }
    const lead = (mine - theirs) / Math.max(mine, theirs, 1);
    const topFlag = Math.max(...this.flagOdds.map((o) => o.p), 0);
    return {
      ply: S.ply,
      round: (S.ply >> 1) + 1,
      opening: S.ply < 24,
      late: mine + theirs < 1500,
      mine, theirs, lead,
      known: alive ? known / alive : 1, // 已掌握身分的敵棋比例
      air, sea,
      siege: this.siege,
      threat: this.base0.threat,
      chance: this.base0.chance,
      hot: this.base0.hot,
      hotV: this.base0.hotV,
      topFlag,
      mood: this.mood,
      quiet: Math.max(0, (S.ply - S.lastCap) / 2),
      cutMe: S.ctl[depotOf(S.side)] !== S.side,
      cutFoe: S.ctl[depotOf(1 - S.side)] === S.side,
    };
  }

  // ── 位置價值 ──
  advance(id, cell, t) {
    let best = 0;
    if (BRANCH[t] === ARMY) {
      if (!isLand(cell)) return 0;
      for (const g of this.landGoals) {
        const v = g.g * DECAY ** landTurns(cell, g.cell);
        if (v > best) best = v;
      }
      return best * DESIRE[t] * this.w.adv;
    }
    if (t === T.BB || t === T.CA) {
      for (const g of this.landGoals) {
        const d = shipTurns(cell, g.cell);
        if (d > 20) continue;
        const v = 0.75 * g.g * DECAY ** d;
        if (v > best) best = v;
      }
    }
    for (const g of this.seaGoals) {
      const v = g.g * DECAY ** (isSea(cell) ? seaTurns(cell, g.cell) : 9);
      if (v > best) best = v;
    }
    if (t === T.GB && isSea(cell)) {
      // 炮艦喜歡能炮擊敵岸、並能掩護主攻鐵橋的位置
      const coast = this.S.side ? 6 : 10;
      const row = this.axis > 0 ? 14 : 2;
      const v = 7 * DECAY ** (Math.abs(colOf(cell) - coast) / 2 + Math.abs(rowOf(cell) - row) / 5);
      if (v > best) best = v;
    }
    return best * DESIRE[t] * this.w.adv * this.w.navy;
  }

  guardWorth(cell, t) {
    if (this.siege < 0.02 || this.flagCell < 0 || BRANCH[t] !== ARMY || !isLand(cell)) return 0;
    return this.w.guard * 16 * Math.min(1.5, this.siege) * DEFEND[t] * 0.68 ** landTurns(cell, this.flagCell);
  }

  /** 翻開一枚敵棋的情報價值。 */
  infoWorth(q) {
    let v = this.infoMemo.get(q);
    if (v === undefined) {
      v = this.infoOf(q);
      this.infoMemo.set(q, v);
    }
    return v;
  }

  infoOf(q) {
    const sc = this.sc;
    const k = q - sc.base;
    let h = 0;
    for (const t of sc.types[k]) {
      const p = sc.P[k * TYPES + t];
      h -= p * Math.log(p);
    }
    h = Math.min(1, h / 2.8);
    const cell = this.S.C[q];
    let near = 0;
    for (const g of this.landGoals) if (cheb(g.cell, cell) <= 3) near = Math.max(near, g.g / 30);
    let v = (3 + 0.12 * sc.worth[k]) * h * (0.6 + Math.min(1, near));
    if (IS_CITY[cell]) {
      const pf = sc.P[k * TYPES + T.FLG];
      v += 60 * pf * (1 - pf);
    }
    return v;
  }

  /** 飛行途中遭高射炮或戰鬥機擊落的機率。 */
  flightRisk(id, to, land = false) {
    const S = this.S;
    const sc = this.sc;
    const from = S.C[id];
    let safe = 1;
    for (const n of flightPath(S, from, to)) {
      const q = S.at[n];
      if (n === to || q < 0 || sideOf(q) === S.side) continue;
      safe *= 1 - sc.p(q, T.AA) - sc.p(q, T.FTR);
    }
    if (S.T[id] === T.BMR && to !== from) {
      for (const j of NEAR8[to]) {
        const q = S.at[j];
        if (q >= 0 && sideOf(q) !== S.side) safe *= 1 - sc.p(q, T.AA);
      }
    }
    return 1 - safe;
  }

  /** 計算一個行動的全部特徵。lite 為推演用的精簡版，略過只有心智模型才看的項目。 */
  features(a, lite = false) {
    const S = this.S;
    const sc = this.sc;
    const id = a.p;
    const t = S.T[id];
    const from = S.C[id];
    const v = sc.myValue[id];
    const f = {
      a, id, t, from, b: BRANCH[t], v, kind: 'move', to: a.to >= 0 ? a.to : from,
      pw: 0, pl: 0, pb: 0, pn: 0, gain: 0, loss: 0, flag: 0, target: -1,
      info: 0, adv: 0, grd: 0, site: 0, dThreat: 0, dChance: 0, exposed: 0,
      support: 0, foes: 0, steps: 0, rail: 0, special: 0,
      guards: 0, joint: 0, trap: 0, hub: 0, known: 0, wins: this.wins.get(id) || 0,
      fresh: !lite && this.trail.some(([p, , , ply]) => p === id && S.ply - ply <= 6) ? 0 : 1,
      again: this.lastPiece === id ? 1 : 0,
    };
    switch (a.k) {
      case 'mv': {
        const q = S.at[a.to];
        f.steps = cheb(from, a.to);
        f.rail = RAIL[from] && RAIL[a.to] && f.steps >= 2 ? 1 : 0;
        if (q >= 0) this.battle(f, q);
        else this.shift(f, id, a.to, 1);
        break;
      }
      case 'fly': {
        const shot = this.flightRisk(id, a.to);
        f.loss += shot * v;
        f.steps = cheb(from, a.to);
        if (a.tg >= 0) {
          const q = S.at[a.tg];
          if (t === T.REC) {
            f.kind = 'recon';
            f.target = q;
            f.info = (1 - shot) * this.infoWorth(q);
            for (const j of NEAR8[a.to]) {
              const o = S.at[j];
              if (o >= 0 && o !== q && sideOf(o) !== S.side && !S.R[o]) {
                f.info += 0.35 * (1 - shot) * this.infoWorth(o)
                  * (sc.p(o, T.MIN) + sc.p(o, T.GAS) + sc.p(o, T.TRP) + sc.p(o, T.FRT));
              }
            }
          } else {
            this.battle(f, q, 1 - shot);
            if (a.tg2 >= 0) {
              const q2 = S.at[a.tg2];
              for (const u of sc.types[q2 - sc.base]) {
                if (IS_INF[u]) f.gain += (1 - shot) * sc.p(q2, u) * VALUE[u];
              }
            }
          }
        } else {
          f.kind = 'move';
        }
        break;
      }
      case 'aa': case 'gun': case 'fort':
        this.battle(f, S.at[a.tg]);
        if (!S.R[id]) f.special -= 2;
        break;
      case 'msl': {
        this.battle(f, S.at[a.tg]);
        let safe = 1;
        for (const n of missilePath(from, a.to) || []) {
          const q = S.at[n];
          if (n !== a.tg && q >= 0 && sideOf(q) !== S.side) safe *= 1 - sc.p(q, T.FTR);
        }
        f.gain *= safe;
        break;
      }
      case 'drop': {
        f.kind = 'drop';
        f.target = a.q;
        const shot = this.flightRisk(id, a.to);
        f.loss += shot * (v + sc.myValue[a.q]);
        const tq = S.T[a.q];
        f.adv += (1 - shot) * (this.advance(a.q, a.tg, tq) - this.advance(a.q, S.C[a.q], tq));
        f.site += this.siteWorth(a.tg);
        f.special -= 9; // 一局一次，留給值得的時機
        f.to = a.tg;
        break;
      }
      case 'tag': {
        f.kind = 'recon';
        f.target = S.at[a.tg];
        f.info = this.infoWorth(f.target);
        f.special -= 7;
        break;
      }
      case 'mark': {
        f.kind = 'ability';
        let s = -5;
        for (const j of [from, ...NEAR8[from]]) {
          const q = S.at[j];
          if (q < 0) continue;
          if (sideOf(q) === S.side) s -= IS_INF[S.T[q]] && q !== id ? 1.2 : 0;
          else for (const u of sc.types[q - sc.base]) if (IS_INF[u]) s += 4 * sc.p(q, u);
        }
        f.special = s - (S.marks.some((m) => m.side === S.side) ? 6 : 0);
        break;
      }
      case 'purge': {
        f.kind = 'ability';
        f.loss = v;
        const zone = (c) => (colOf(c) <= 5 ? 0 : colOf(c) >= 11 ? 2 : 1);
        for (let q = 0; q < PER_SIDE * 2; q++) {
          if (S.C[q] < 0 || zone(S.C[q]) !== zone(from)) continue;
          if (sideOf(q) === S.side) f.loss += S.T[q] === T.GAS ? sc.myValue[q] : 0;
          else f.gain += sc.p(q, T.GAS) * VALUE[T.GAS];
        }
        break;
      }
      default:
    }
    if (lite) return f;
    const spot = f.target >= 0 && f.kind !== 'drop' ? S.C[f.target] : f.to;
    f.joint = this.jointAt(spot, f.b);
    f.hub = HUBS.reduce((m, h) => Math.max(m, 3 - cheb(h, f.to)), 0) / 3;
    if (f.target >= 0 && f.kind !== 'drop') {
      const k = f.target - sc.base;
      f.known = 1 / sc.types[k].length;
      f.trap = sc.p(f.target, T.MIN) + sc.p(f.target, T.TRP);
      for (const j of NEAR8[spot]) {
        const q = S.at[j];
        if (q >= 0 && sideOf(q) !== S.side) f.guards++;
      }
    }
    return f;
  }

  /** 有幾個「其他軍種」的己方棋子在三格內可以呼應。 */
  jointAt(cell, branch) {
    const S = this.S;
    let n = 0;
    const base = S.side * PER_SIDE;
    for (let id = base; id < base + PER_SIDE; id++) {
      const c = S.C[id];
      if (c < 0 || BRANCH[S.T[id]] === branch || IS_FIXED[S.T[id]]) continue;
      if (cheb(c, cell) <= 3) n++;
    }
    return Math.min(3, n);
  }

  siteWorth(cell) {
    const S = this.S;
    const k = FAC_AT[cell];
    if (k < 0 || S.ctl[k] === S.side) return 0;
    const f = FACILITIES[k];
    const w = { city: 16, depot: 26, airbase: 9, anchor: 13, camp: 5 }[f.kind];
    return w * this.w.site;
  }

  /** 純移動的特徵。chance 為該移動真的發生的機率。 */
  shift(f, id, to, p) {
    const S = this.S;
    const t = S.T[id];
    f.adv += p * (this.advance(id, to, t) - this.advance(id, f.from, t));
    f.grd += p * (this.guardWorth(to, t) - this.guardWorth(f.from, t));
    f.site += p * (BRANCH[t] === NAVY && isLand(to) && !isLand(f.from) ? this.siteWorth(to) : this.siteWorth(to));
    // 離開己方仍握有的要點，等於放棄守備
    const k = FAC_AT[f.from];
    if (k >= 0 && FACILITIES[k].kind === 'city' && FACILITIES[k].side === S.side) f.site -= 1.5 * p;
    for (const j of NEAR8[to]) {
      const q = S.at[j];
      if (q < 0 || q === id) continue;
      if (sideOf(q) === S.side) f.support += IS_FIXED[S.T[q]] ? 0.3 : 1;
      else f.foes++;
    }
    if (t === T.GB && S.X[id]) f.special += isCoast(to) ? -1.5 : 2.5;
  }

  battle(f, q, p = 1) {
    const S = this.S;
    const sc = this.sc;
    const r = sc.duel(f.id, q);
    f.kind = 'attack';
    f.target = q;
    f.pw = r.w; f.pl = r.l; f.pb = r.b; f.pn = r.n;
    f.gain += p * r.gain;
    f.loss += p * r.loss;
    f.flag = p * r.flag;
    f.info += 0.3 * p * this.infoWorth(q);
    if (f.a.k === 'mv' && !f.a.ret) this.shift(f, f.id, f.a.to, r.w * p);
    if (f.a.k === 'fly' && FAC_AT[S.C[q]] === depotOf(1 - S.side)) f.special += 6 * r.w; // 戰略轟炸
    if (f.a.k === 'gun') f.special -= 1;
  }

  /** 假設行動後的攻守變化：依勝、敗、同歸分別推演再加權。 */
  consequence(f) {
    const S = this.S;
    const sc = this.sc;
    const { a, id } = f;
    const from = S.C[id];
    const q = f.kind === 'attack' ? f.target : -1;
    const eval1 = (myTo, foeGone) => {
      const qc0 = q >= 0 ? S.C[q] : -1;
      if (foeGone) {
        S.at[qc0] = -1;
        S.C[q] = -1;
      }
      S.at[from] = -1;
      if (myTo >= 0) {
        S.C[id] = myTo;
        S.at[myTo] = id;
      } else S.C[id] = -1;
      const x = S.X[id];
      if (a.k === 'gun') S.X[id] = 1;
      const r = sc.assess(id, q);
      const own = myTo >= 0 ? sc.risk[id] : 0;
      S.X[id] = x;
      if (myTo >= 0) S.at[myTo] = -1;
      S.C[id] = from;
      S.at[from] = id;
      if (foeGone) {
        S.C[q] = qc0;
        S.at[qc0] = q;
      }
      return [
        r.threat - this.base0.threat + this.w.guard * (r.peril - this.base0.peril),
        r.chance - this.base0.chance,
        own,
      ];
    };
    let parts;
    if (f.kind === 'attack') {
      const stay = a.k === 'mv' && !a.ret ? a.to : a.k === 'fly' ? a.to : from;
      const back = a.k === 'fly' ? a.to : from;
      parts = [];
      if (f.pw > 0.02) parts.push([f.pw, stay, true]);
      if (f.pl > 0.02) parts.push([f.pl, -1, false]);
      if (f.pb > 0.02) parts.push([f.pb, -1, true]);
      if (f.pn > 0.02) parts.push([f.pn, back, false]);
    } else if (f.kind === 'drop') {
      const from2 = S.C[a.q];
      S.at[from2] = -1;
      S.C[a.q] = a.tg;
      S.at[a.tg] = a.q;
      const r = eval1(a.to, false);
      S.at[a.tg] = -1;
      S.C[a.q] = from2;
      S.at[from2] = a.q;
      [f.dThreat, f.dChance, f.exposed] = r;
      return;
    } else if (a.k === 'mv' || a.k === 'fly') {
      parts = [[1, a.to, false]];
    } else {
      parts = [];
    }
    let sum = 0;
    for (const [p, to, gone] of parts) {
      const [dt, dc, own] = eval1(to, gone);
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
    const w = this.w;
    let s = w.gain * Math.min(f.gain, 600) - w.loss * f.loss;
    if (f.kind === 'attack') s -= 1.2 * f.pn;
    if (f.pb > 0) s += (w.trade ?? 0) * f.pb * Math.min(f.v, 40) * 0.3;
    s += w.info * f.info + f.adv * this.push + f.grd + f.site + f.special;
    s += w.chance * Math.max(-160, Math.min(160, f.dChance)) 
      - w.risk * (f.dThreat > 0 ? this.dare : 1) * Math.max(-300, Math.min(300, f.dThreat));
    s += w.support * 0.35 * Math.min(4, f.support);
    if (f.b === AIR && f.kind === 'attack') s *= f.gain > f.loss ? w.air : 1;
    if (f.b === NAVY && f.kind === 'attack') s *= f.gain > f.loss ? w.navy : 1;
    // 不要原地踱步
    for (const [p, src, dst, ply] of this.trail) {
      if (p === f.id && this.S.ply - ply <= 12 && f.a.to === src && f.from === dst && f.kind === 'move') s -= 4;
      if (p === f.id && this.S.ply - ply <= 12 && f.a.to === src && f.kind === 'move') s -= 1.2;
    }
    return s;
  }

  /** 心智模型加權：回傳加分與貢獻最大的模型。 */
  mind(f) {
    let sum = 0;
    let best = -1;
    let top = 0.15;
    const parts = [];
    this.models.forEach((m, i) => {
      const g = m.when ? m.when(this.ctx, this) : 1;
      if (!g) {
        parts.push(0);
        return;
      }
      const v = g * m.score(f, this.ctx, this);
      sum += v;
      parts.push(v);
      if (v > top) {
        top = v;
        best = i;
      }
    });
    f.model = best;
    f.minds = parts;
    return sum;
  }

  // ── 供心智模型使用的判斷 ──
  /** 是否朝主攻方向前進（0 或 1，依前進幅度略增）。 */
  towardAxis(f) {
    if (f.adv <= 0) return 0;
    const r = rowOf(f.to);
    const ok = this.axis > 0 ? r >= 9 : r <= 7;
    return ok ? Math.min(1.5, 0.6 + f.adv / 6) : 0;
  }

  /** 是否逼近敵方要點而自身安全。 */
  nearSite(f) {
    if (f.b === AIR || f.exposed > 0.3 * f.v) return 0;
    let best = 0;
    for (const g of this.landGoals) {
      const d = cheb(g.cell, f.to);
      if (d <= 2 && cheb(g.cell, f.from) > d) best = Math.max(best, 1);
    }
    return best;
  }

  hitsDepot(f) {
    return f.target >= 0 && f.kind === 'attack'
      && FAC_AT[this.S.C[f.target]] === depotOf(1 - this.S.side) && f.pw > 0.3;
  }

  /** 由上下邊緣切入。 */
  fromEdge(f) {
    const r = rowOf(f.to);
    return f.adv > 0 && (r >= 14 || r <= 2) ? Math.min(1.4, 0.5 + f.adv / 6) : 0;
  }

  /** 先處理離己方最近的目標。 */
  nearestFirst(f) {
    if (f.adv <= 0 && f.kind !== 'attack') return 0;
    const home = this.S.side ? 16 : 0;
    const depth = Math.abs(colOf(f.kind === 'attack' ? this.S.C[f.target] : f.to) - home);
    return f.kind === 'attack' ? f.pw * (depth <= 10 ? 1 : 0.4) : Math.max(0, 0.9 - depth * 0.05);
  }

  /**
   * 排出所有行動的優先順序。
   * @param {object} S 己方視角局面（敵棋身分已遮蔽）
   * @param {Intel} intel 己方情報
   * @param {{prior?:Float32Array, branch?:number, deep?:number}} opt
   */
  rank(S, intel, opt = {}) {
    this.prepare(S, intel, opt.prior);
    let list = allActions(S).filter((a) => a.k !== 'relay');
    if (opt.branch !== undefined) list = list.filter((a) => BRANCH[S.T[a.p]] === opt.branch);
    let cands = list.map((a) => {
      const f = this.features(a);
      f.quick = this.plain(f) + 0.35 * f.info;
      return f;
    });
    cands.sort((x, y) => y.quick - x.quick);
    const wide = opt.wide || 70;
    const keep = cands.slice(0, wide);
    for (const f of cands.slice(wide)) if (f.kind === 'attack' && f.gain > f.loss * 0.6 && keep.length < wide * 2) keep.push(f);
    cands = keep;
    for (const f of cands) {
      this.consequence(f);
      f.score = this.plain(f) + this.mind(f) + this.w.noise * (this.rand() - 0.5) * 2;
    }
    cands.sort((x, y) => y.score - x.score);
    return cands;
  }

  /** 推演用的快速決策：只看基準分，並對前幾名做一步攻守檢查。 */
  quick(S, P) {
    this.axis = 0;
    this.prepare(S, null, null, P);
    const cands = [];
    for (const a of allActions(S)) {
      if (a.k === 'relay' || a.k === 'purge' || a.k === 'mark' || a.k === 'tag') continue;
      const f = this.features(a, true);
      f.quick = this.plain(f);
      cands.push(f);
    }
    cands.sort((x, y) => y.quick - x.quick);
    let best = null;
    for (const f of cands.slice(0, this.w.narrow ?? 10)) {
      this.consequence(f);
      f.score = this.plain(f) + this.w.noise * (this.rand() - 0.5) * 2;
      if (!best || f.score > best.score) best = f;
    }
    if (!best || (best.score < 0.9 && S.cfg.mode === 'joint')) return { k: 'end' };
    return best.a;
  }

  /** 決定下一道命令；沒有值得做的事就結束回合。 */
  decide(S, intel, opt = {}) {
    const ranked = this.rank(S, intel, opt);
    if (opt.ms > 0 && ranked.length > 1) {
      this.fast ||= new Brain({ weights: { noise: 0.3 } }, 7);
      deepen({ brain: this, fast: this.fast, S, intel, foeP: opt.foeP, ranked, ...opt.deep, ms: opt.ms });
    }
    const best = ranked[0];
    const floor = S.cfg.mode === 'joint' ? 0.9 : -1e9;
    if (!best || best.score < floor) return { a: { k: 'end' }, ranked };
    // 戰場轉令：兩名官兵都有好機會時才動用
    if (!S.once[S.side] && S.cap >= 99) {
      const inf = ranked.filter((f) => IS_INF[f.t] && f.score > 14).slice(0, 4);
      const pair = inf.find((f) => f.id !== inf[0]?.id && f.target !== inf[0]?.target);
      const sig = this.findOwn(S, T.SIG);
      if (sig >= 0 && pair && inf[0].score + pair.score > 45) return { a: { k: 'relay', p: sig }, ranked };
    }
    return { a: best.a, best, ranked };
  }

  findOwn(S, type) {
    const base = S.side * PER_SIDE;
    for (let id = base; id < base + PER_SIDE; id++) if (S.T[id] === type && S.C[id] >= 0) return id;
    return -1;
  }
}
