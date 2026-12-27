// 戰場評估：把一個「只含公開資訊」的局面，轉成威脅、機會與各種特徵。
// 這裡不含任何人物性格；性格在 personas.js 與 brain.js 加權。

import {
  CELLS, FACILITIES, IS_BASE, IS_CAMP, IS_CITY, IS_NODE, LANDING, LANE, NEAR4, NEAR8, NODE_REACH,
  RAIL, ROAD, TRACK, airPath, cheb, colOf, disc, isLand, isSea,
} from '../core/board.js';
import {
  AIR, ARMY, NAVY, BOTH, BRANCH, IS_FIXED, IS_INF, IS_SPECIALIST, LOSE, NONE, PER_SIDE, REPEL, T,
  TYPES, VALUE, WIN, clash,
} from '../core/pieces.js';
import {
  RULE, SHELL, deployBoost, depotOf, inContamination, isCut, isParked, lostAnchors, missilePath,
  railSteps, roadSteps, seaSteps, sideOf,
} from '../core/rules.js';
import { landTurns, seaTurns, shipTurns } from './geo.js';

// 交戰方式
export const M_CONTACT = 0;
export const M_AA = 1;
export const M_FORT = 2;
export const M_MISSILE = 3;
export const M_SHELL = 4;
export const M_STRIKE = 5;
export const M_BOMB = 6;
export const M_LANDING = 7;
const MODES = 8;

/** 敵方在不知道我方棋種時，各棋種願意主動出擊的程度。 */
const BOLD = Float64Array.from({ length: TYPES }, (_, t) => {
  if (t === T.CIC) return 0.15;
  if (t === T.COR) return 0.35;
  if (t === T.SIG || t === T.CHM) return 0.08;
  if (t === T.ENG) return 0.3;
  if (t === T.FTR) return 0.75;
  if (t === T.MSL || t === T.ATM) return 0.5;
  return 0.6;
});

/** 哪些棋種能以某種方式進攻。 */
const MODE_OK = Array.from({ length: MODES }, () => new Uint8Array(TYPES));
for (let t = 0; t < TYPES; t++) {
  if (!IS_FIXED[t] && BRANCH[t] !== AIR) MODE_OK[M_CONTACT][t] = 1;
  if (t === T.AA) MODE_OK[M_AA][t] = 1;
  if (t === T.FRT) MODE_OK[M_FORT][t] = 1;
  if (t === T.MSL) MODE_OK[M_MISSILE][t] = 1;
  if (t === T.GB) MODE_OK[M_SHELL][t] = 1;
  if (t === T.FTR || t === T.HEL) MODE_OK[M_STRIKE][t] = 1;
  if (t === T.BMR) MODE_OK[M_BOMB][t] = 1;
  if (t === T.BB || t === T.CA) MODE_OK[M_LANDING][t] = 1;
}

/** 敵棋距離我方軍旗還有幾回合時的危險值。 */
const PERIL = [0, 150, 70, 30, 13, 6, 3];

// 交戰估值快取：全模組共用一份，以版本號區分不同次思考，省去反覆配置記憶體
const EV_SIZE = PER_SIDE * 2 * PER_SIDE * 2 * MODES;
const evStamp = new Int32Array(EV_SIZE);
const evCache = new Float64Array(EV_SIZE);
const killCache = new Float32Array(EV_SIZE);
let evVersion = 0;

const stamp = new Int32Array(CELLS);
let now = 0;
const qc = new Int16Array(CELLS);
const qd = new Int16Array(CELLS);

/** 機率表的摘要；推演時同一份機率表會重複使用，因此以 WeakMap 記住。 */
const digests = new WeakMap();
function digestOf(P) {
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

export class Scene {
  /**
   * @param {object} S 觀察方視角的局面（敵棋身分已遮蔽）
   * @param {Float64Array} P intel.probs() 的結果
   * @param {object} w 權重（至少含 loss、gain、trade）
   */
  constructor(S, P, w) {
    this.S = S;
    this.me = S.side;
    this.foe = 1 - S.side;
    this.mine = this.me * PER_SIDE;
    this.base = this.foe * PER_SIDE;
    this.P = P;
    this.w = w;
    const digest = digestOf(P);
    this.types = digest.types; // 每枚敵棋仍可能的棋種
    this.worth = digest.worth; // 期望子力
    this.fixed = digest.fixed; // 不可移動的機率
    this.myValue = new Float64Array(PER_SIDE * 2);
    for (let id = this.mine; id < this.mine + PER_SIDE; id++) {
      const t = S.T[id];
      let v = VALUE[t];
      if (t <= T.LTG) v *= w.high ?? 1;
      this.myValue[id] = v;
    }
    this.lastKill = 0; // 最近一次 attackValue 的擊殺機率
    this.kill = new Float64Array(PER_SIDE); // 每枚敵棋下回合被我方解決的最高機率
    this.evNow = ++evVersion;
    this.flagId = -1;
    for (let id = this.mine; id < this.mine + PER_SIDE; id++) if (S.T[id] === T.FLG) this.flagId = id;
    this.supply = [this.me, this.foe].map((s) =>
      [3, 13].filter((f) => S.ctl[f] === s).map((f) => FACILITIES[f].cell));
  }

  p(id, t) {
    return this.P[(id - this.base) * TYPES + t];
  }

  /** 某格附近有沒有敵方補給（推估未明裝甲兵的威懾是否有效）。 */
  foeSupplied(cell) {
    return this.supply[1].some((c) => cheb(c, cell) <= 3);
  }

  /** 我方棋子 id 進攻敵棋 d 的勝負機率與期望得失。 */
  duel(id, d, at = this.S.C[id]) {
    const S = this.S;
    const t = S.T[id];
    const cell = S.C[d];
    const k = d - this.base;
    const o = k * TYPES;
    const land = isLand(cell);
    const parked = BRANCH[S.T[d]] === AIR && isParked(S, d);
    const boost = IS_INF[t] === 1 && this.armorBeside(at, id);
    const deter = this.foeSupplied(cell);
    const x = {
      dugIn: S.H[d] >= 1, city: IS_CITY[cell] === 1, boost, air: false, land, deter,
    };
    const r = { w: 0, l: 0, b: 0, n: 0, gain: 0, loss: 0, flag: 0 };
    const v = this.myValue[id];
    for (const u of this.types[k]) {
      const p = this.P[o + u];
      x.air = BRANCH[u] === AIR && !parked;
      const res = clash(t, u, x);
      const vu = u === T.FLG ? 1000 : VALUE[u];
      if (res === WIN) {
        r.w += p;
        r.gain += p * vu;
        if (u === T.FLG) r.flag += p;
      } else if (res === LOSE) {
        r.l += p;
        r.loss += p * v;
      } else if (res === BOTH) {
        r.b += p;
        r.gain += p * vu;
        r.loss += p * v;
      } else {
        r.n += p;
      }
    }
    return r;
  }

  armorBeside(cell, self) {
    const S = this.S;
    for (const j of NEAR8[cell]) {
      const q = S.at[j];
      if (q >= 0 && q !== self && sideOf(q) === this.me && S.T[q] === T.ARM && S.U[q] < RULE.supplyTurns) return true;
    }
    return false;
  }

  /** 我方以某方式進攻的淨期望值（含人物對得失的看法）。 */
  attackValue(id, d) {
    const r = this.duel(id, d);
    const w = this.w;
    this.lastKill = r.w + r.b;
    return w.gain * Math.min(r.gain, 400) - w.loss * r.loss - 1.5 * r.n;
  }

  /** 敵棋 a 以某方式進攻我方棋子 d，我方的期望損失。 */
  menace(a, d, mode) {
    const S = this.S;
    const k = a - this.base;
    const o = k * TYPES;
    const t = S.T[d];
    const cell = S.C[d];
    const camp = IS_CAMP[cell] === 1;
    const air = BRANCH[t] === AIR && !isParked(S, d);
    const x = {
      dugIn: t === T.RIF && S.H[d] >= 1,
      city: IS_CITY[cell] === 1,
      deter: t === T.ARM && S.U[d] < RULE.supplyTurns,
      boost: false,
      air,
      land: isLand(cell),
    };
    const known = S.R[d] === 1;
    const v = t === T.FLG ? 1000 : this.myValue[d];
    const ok = MODE_OK[mode];
    let loss = 0;
    for (const u of this.types[k]) {
      if (!ok[u]) continue;
      if (mode === M_CONTACT) {
        if (camp && IS_INF[u]) continue;
        if (air && u !== T.TK && u !== T.MSL && u !== T.GB && u !== T.DD) continue;
        if (u === T.MSL && (IS_CITY[cell] || IS_BASE[cell])) continue;
      }
      const res = clash(u, t, x);
      if (res === NONE || res === REPEL) continue;
      const p = this.P[o + u];
      const dies = res === WIN || res === BOTH;
      const costs = res === LOSE || res === BOTH;
      if (known) {
        const profit = (dies ? v : 0) - (costs ? VALUE[u] : 0);
        if (profit > 0) loss += p * profit;
      } else {
        const will = BOLD[u];
        if (dies) loss += p * will * v;
        if (costs) loss -= p * will * VALUE[u] * 0.35;
      }
    }
    return loss > 0 ? loss : 0;
  }

  /** 帶快取的估值：同一次思考中，只有移動過的棋子需要重算。 */
  value(a, d, mode, fresh) {
    if (fresh) return sideOf(a) === this.me ? this.attackValue(a, d) : this.menace(a, d, mode);
    const i = (a * PER_SIDE * 2 + d) * MODES + mode;
    if (evStamp[i] === this.evNow) {
      this.lastKill = killCache[i];
      return evCache[i];
    }
    const v = sideOf(a) === this.me ? this.attackValue(a, d) : this.menace(a, d, mode);
    evStamp[i] = this.evNow;
    evCache[i] = v;
    killCache[i] = this.lastKill;
    return v;
  }

  /** 列舉 side 方下一回合所有可能的攻擊：hit(進攻者, 目標, 方式)。 */
  scan(side, hit) {
    const S = this.S;
    const base = side * PER_SIDE;
    const own = side === this.me;
    const cut = isCut(S, side);
    const sea = seaSteps(S, side);
    const shut = lostAnchors(S, side) >= 2;
    for (let id = base; id < base + PER_SIDE; id++) {
      const from = S.C[id];
      if (from < 0) continue;
      const t = S.T[id];
      const b = BRANCH[t];
      const k = id - this.base;
      if (b === ARMY) {
        if (own ? !IS_FIXED[t] : this.fixed[k] < 0.97) {
          const noFight = own && ((t === T.MSL || t === T.ATM) && cut
            || (IS_INF[t] && !IS_SPECIALIST[t] && S.marks.length > 0 && inContamination(S, from)));
          if (!noFight) {
            this.spread(from, ROAD, own ? roadSteps(S, id) : RULE.road, side, (q) => {
              if (own) {
                const c = S.C[q];
                if (IS_INF[t] && IS_CAMP[c]) return;
                if (t === T.MSL && (IS_CITY[c] || IS_BASE[c])) return;
                if (BRANCH[S.T[q]] === AIR && !isParked(S, q) && t !== T.TK && t !== T.MSL) return;
              }
              hit(id, q, M_CONTACT);
            });
            if (RAIL[from]) {
              this.spread(from, TRACK, own ? Math.min(railSteps(t), 12) : RULE.rail, side, (q) => {
                if (own) {
                  const c = S.C[q];
                  if (IS_INF[t] && IS_CAMP[c]) return;
                  if (t === T.MSL && (IS_CITY[c] || IS_BASE[c])) return;
                  if (BRANCH[S.T[q]] === AIR && !isParked(S, q) && t !== T.TK && t !== T.MSL) return;
                }
                hit(id, q, M_CONTACT);
              });
            }
          }
        }
        if (own ? t === T.AA : this.p(id, T.AA) > 0.01) {
          for (const j of disc(RULE.aaShot)[from]) {
            const q = S.at[j];
            if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] === AIR) hit(id, q, M_AA);
          }
        }
        if (own ? t === T.FRT : this.p(id, T.FRT) > 0.3) {
          for (const j of NEAR8[from]) {
            const q = S.at[j];
            if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR) hit(id, q, M_FORT);
          }
        }
        if (own && t === T.MSL && !cut) this.missiles(id, from, side, hit);
      } else if (b === NAVY) {
        const lander = own ? t === T.BB || t === T.CA : this.p(id, T.BB) + this.p(id, T.CA) > 0.02;
        if (isLand(from)) {
          for (const j of NEAR4[from]) {
            const q = S.at[j];
            if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR && (isSea(j) || LANDING[j])) {
              hit(id, q, M_LANDING);
            }
          }
          continue;
        }
        this.spread(from, LANE, sea, side, (q) => {
          if (own && BRANCH[S.T[q]] === AIR && t !== T.GB && t !== T.DD) return;
          hit(id, q, M_CONTACT);
        }, lander && !shut ? (q) => hit(id, q, M_LANDING) : null);
        if (!shut && (own ? t === T.GB && !S.X[id] : this.p(id, T.GB) > 0.02)) {
          for (const j of SHELL[from]) {
            const q = S.at[j];
            if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR) hit(id, q, M_SHELL);
          }
        }
      } else {
        this.airHits(id, from, t, own, side, hit);
      }
    }
  }

  /** 從 from 擴散 max 步，遇敵回報；landing 供艦艇搶灘。 */
  spread(from, graph, max, side, onFoe, landing = null) {
    const S = this.S;
    now++;
    let h = 0;
    let n = 0;
    qc[n] = from;
    qd[n++] = 0;
    stamp[from] = now;
    while (h < n) {
      const c = qc[h];
      const d = qd[h++];
      if (d >= max) continue;
      for (const j of graph[c]) {
        if (stamp[j] === now) continue;
        stamp[j] = now;
        const q = S.at[j];
        if (q < 0) {
          qc[n] = j;
          qd[n++] = d + 1;
        } else if (sideOf(q) !== side) onFoe(q);
      }
      if (landing) {
        for (const j of NEAR4[c]) {
          if (stamp[j] === now || !LANDING[j]) continue;
          stamp[j] = now;
          const q = S.at[j];
          if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR) landing(q);
        }
      }
    }
  }

  missiles(id, from, side, hit) {
    const S = this.S;
    const seen = new Set();
    for (const n of [from, ...NEAR8[from]]) {
      if (!IS_NODE[n]) continue;
      for (const [to, d] of NODE_REACH[n]) {
        if (d > RULE.missile) break;
        for (const j of [to, ...NEAR8[to]]) {
          const q = S.at[j];
          if (q < 0 || sideOf(q) === side || seen.has(q) || IS_CITY[j] || IS_BASE[j]) continue;
          seen.add(q);
          hit(id, q, M_MISSILE);
        }
      }
    }
  }

  airHits(id, from, t, own, side, hit) {
    const S = this.S;
    if (own && t === T.REC) return;
    if (!IS_NODE[from]) return;
    const strike = own ? t === T.FTR || t === T.HEL : this.p(id, T.FTR) + this.p(id, T.HEL) > 0.02;
    const bomb = own ? t === T.BMR : this.p(id, T.BMR) > 0.02;
    const range = own ? RULE.fly[t] : 8;
    now++;
    const mark = now;
    for (const [to, d] of NODE_REACH[from]) {
      if (d > range) break;
      if (to !== from && S.at[to] >= 0) continue;
      for (const j of disc(bomb && d <= 6 ? 2 : 1)[to]) {
        const q = S.at[j];
        if (q < 0 || stamp[j] === mark || sideOf(q) === side) continue;
        const near = cheb(to, j) <= 1;
        const b = BRANCH[S.T[q]];
        if (strike && near && !IS_CITY[j]) {
          if (own && t === T.HEL && (b === AIR || (b === NAVY && isSea(j)))) continue;
          stamp[j] = mark;
          hit(id, q, M_STRIKE);
        } else if (bomb && (b === ARMY || (b === NAVY && isLand(j)) || (b === AIR && isParked(S, q)))) {
          if (!strike || near) stamp[j] = mark;
          hit(id, q, M_BOMB);
        }
      }
    }
  }

  /**
   * 一步之內的攻守態勢。
   * @param {number} moved 這次假設中動過的棋子（其估值不可用快取）
   * @returns {{threat:number, chance:number, hot:number, risk:Float64Array}}
   */
  assess(moved = -1, moved2 = -1) {
    const S = this.S;
    const risk = this.risk || (this.risk = new Float64Array(PER_SIDE * 2));
    const riskBy = this.riskBy || (this.riskBy = new Uint8Array(PER_SIDE * 2));
    risk.fill(0);
    const single = S.cfg.mode === 'single';
    this.scan(this.foe, (a, d, mode) => {
      const v = this.value(a, d, mode, a === moved || d === moved || d === moved2);
      if (v > risk[d]) {
        risk[d] = v;
        riskBy[d] = BRANCH[S.T[a]];
      }
    });
    const top = [0, 0, 0];
    const next = [0, 0, 0];
    let hot = -1;
    let hotV = 0;
    for (let id = this.mine; id < this.mine + PER_SIDE; id++) {
      const v = risk[id];
      if (v <= 0 || S.C[id] < 0) continue;
      const b = riskBy[id];
      if (v > top[b]) {
        next[b] = top[b];
        top[b] = v;
      } else if (v > next[b]) next[b] = v;
      if (v > hotV) {
        hotV = v;
        hot = id;
      }
    }
    const threat = single
      ? Math.max(...top) + 0.25 * (top[0] + top[1] + top[2] - Math.max(...top))
      : top[0] + top[1] + top[2] + 0.25 * (next[0] + next[1] + next[2]);

    const best = [0, 0, 0];
    const second = [0, 0, 0];
    this.kill.fill(0);
    this.scan(this.me, (a, d, mode) => {
      let v = this.value(a, d, mode, a === moved || d === moved || a === moved2);
      const e = d - this.base;
      if (this.lastKill > this.kill[e]) this.kill[e] = this.lastKill;
      if (v <= 0) return;
      // 下回合才輪得到：先扣掉進攻棋在敵方回合中被解決的可能
      v *= 1 - Math.min(0.85, risk[a] / (this.myValue[a] + 1));
      const b = BRANCH[S.T[a]];
      if (v > best[b]) {
        second[b] = best[b];
        best[b] = v;
      } else if (v > second[b]) second[b] = v;
    });
    const chance = single
      ? Math.max(...best) + 0.25 * (best[0] + best[1] + best[2] - Math.max(...best))
      : best[0] + best[1] + best[2] + 0.25 * (second[0] + second[1] + second[2]);
    return { threat, chance, hot, hotV, peril: this.peril() };
  }

  /** 兵臨城下的程度：敵方陸戰棋離我方軍旗越近、越沒有人能攔下，數值越高。 */
  peril() {
    const S = this.S;
    if (this.flagId < 0) return 0;
    const flag = S.C[this.flagId];
    if (flag < 0) return 0;
    let sum = 0;
    for (let k = 0; k < PER_SIDE; k++) {
      const c = S.C[this.base + k];
      if (c < 0 || !isLand(c)) continue;
      const b = BRANCH[S.T[this.base + k]];
      if (b === AIR) continue;
      const turns = b === NAVY ? shipTurns(c, flag) : landTurns(c, flag);
      if (turns > 6) continue;
      sum += PERIL[turns] * (1 - this.fixed[k]) * (1 - 0.92 * this.kill[k]);
    }
    return sum;
  }

  /** 敵方軍旗在各城的機率（以城內棋子的候選機率計）。 */
  flagOdds() {
    const S = this.S;
    return FACILITIES.filter((f) => f.side === this.foe && f.kind === 'city').map((f) => {
      const q = S.at[f.cell];
      return { f, cell: f.cell, q, p: q >= this.base && q < this.base + PER_SIDE ? this.p(q, T.FLG) : 0 };
    });
  }

  /** 敵方陸上棋子對我方軍旗的逼近程度：越大越危險。 */
  siege() {
    const S = this.S;
    if (this.flagId < 0 || S.C[this.flagId] < 0) return 0;
    const flag = S.C[this.flagId];
    let sum = 0;
    for (let id = this.base; id < this.base + PER_SIDE; id++) {
      const c = S.C[id];
      if (c < 0 || !isLand(c) || BRANCH[S.T[id]] === AIR) continue;
      const west = colOf(c) <= 8;
      if (west !== (this.me === 0) && colOf(c) !== 8) continue; // 還在自己那岸
      const turns = BRANCH[S.T[id]] === NAVY ? shipTurns(c, flag) : landTurns(c, flag);
      if (turns < 9) sum += 0.62 ** turns * (1 - this.fixed[id - this.base]);
    }
    return sum;
  }
}

export {
  airPath, deployBoost, depotOf, missilePath, landTurns, seaTurns, shipTurns,
};
