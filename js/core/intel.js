// 情報推理：只用公開資訊（位置、移動、交戰結果、翻開的棋子）推算敵棋可能身分。
// AI、幕僚與玩家的「情報提示」共用這一份，因此 AI 不會偷看暗棋。

import { CELLS, RAIL, ROAD, TRACK, isLand, mirror } from './board.js';
import { AIR, BRANCH, COUNT, IS_FIXED, IS_INF, NAVY, PER_SIDE, T, TYPES, clash } from './pieces.js';
import { canPlace } from './rules.js';

// ── 不考慮阻擋時的步數，用來判斷一次移動洩漏了什麼 ──────
function steps(graph, max) {
  return Array.from({ length: CELLS }, (_, from) => {
    const d = new Uint8Array(CELLS).fill(255);
    d[from] = 0;
    let layer = [from];
    for (let k = 1; k <= max && layer.length; k++) {
      const next = [];
      for (const c of layer) for (const j of graph[c]) if (d[j] === 255) { d[j] = k; next.push(j); }
      layer = next;
    }
    return d;
  });
}
const ROAD_D = steps(ROAD, 4);
const RAIL_D = steps(TRACK, 64);

export class Intel {
  /** @param {number} side 觀察方；被推理的是另一方的 63 枚棋 */
  constructor(side) {
    this.side = side;
    this.base = (1 - side) * PER_SIDE;
    this.cand = []; // 每枚敵棋的候選棋種
    this.home = new Int16Array(PER_SIDE); // 起始格（以西方座標計）
    this.moves = new Uint8Array(PER_SIDE); // 移動次數
    this.version = 0;
  }

  /** 由開局位置建立候選：佈陣規則是公開的。 */
  static start(S, side) {
    const it = new Intel(side);
    for (let k = 0; k < PER_SIDE; k++) {
      const c = S.C[it.base + k];
      const west = it.base ? mirror(c) : c;
      it.home[k] = west;
      const row = new Uint8Array(TYPES);
      for (let t = 0; t < TYPES; t++) row[t] = canPlace(t, west) ? 1 : 0;
      it.cand.push(row);
    }
    return it;
  }

  clone() {
    const it = new Intel(this.side);
    it.cand = this.cand.map((r) => r.slice());
    it.home = this.home.slice();
    it.moves = this.moves.slice();
    return it;
  }

  toJSON() {
    return { side: this.side, cand: this.cand.map((r) => r.join('')), home: [...this.home], moves: [...this.moves] };
  }

  static fromJSON(o) {
    const it = new Intel(o.side);
    it.cand = o.cand.map((s) => Uint8Array.from(s, Number));
    it.home = Int16Array.from(o.home);
    it.moves = Uint8Array.from(o.moves);
    return it;
  }

  isFoe(id) {
    return id >= this.base && id < this.base + PER_SIDE;
  }

  set(id, type) {
    const row = this.cand[id - this.base];
    row.fill(0);
    row[type] = 1;
    this.version++;
  }

  /** 只留下符合條件的候選；若會變成空集合則放棄這次過濾。 */
  keep(id, test) {
    const row = this.cand[id - this.base];
    let left = 0;
    for (let t = 0; t < TYPES; t++) if (row[t] && test(t)) left++;
    if (!left) return;
    for (let t = 0; t < TYPES; t++) if (row[t] && !test(t)) row[t] = 0;
    this.version++;
  }

  /**
   * 吸收一個公開事件。
   * @param {object} v 事件
   * @param {Uint8Array} mine 觀察方自己知道的棋種表（S.T；只讀自己的部分）
   */
  observe(v, mine) {
    switch (v.e) {
      case 'move':
        if (this.isFoe(v.id)) this.onMove(v);
        break;
      case 'fight':
        if (this.isFoe(v.d)) this.onMyAttack(v, mine[v.a]);
        else this.onFoeAttack(v, mine[v.d]);
        break;
      case 'reveal':
        if (this.isFoe(v.id)) this.set(v.id, v.t);
        break;
      case 'flagshow':
        if (this.isFoe(v.id)) {
          this.set(v.id, T.FLG);
          this.set(v.by, T.CIC);
        }
        break;
      case 'para':
        if (this.isFoe(v.by)) this.set(v.by, T.SIG);
        break;
      case 'retreat':
        if (this.isFoe(v.id)) this.set(v.id, T.MEC);
        break;
      case 'splash':
        if (this.isFoe(v.id)) this.set(v.id, T.BMR);
        if (this.isFoe(v.d)) this.keep(v.d, (t) => (IS_INF[t] || BRANCH[t] === NAVY ? 1 : 0) === v.hit);
        break;
      default:
    }
  }

  /**
   * 旁觀者版本：雙方身分都不知道，交戰只有在另一方已翻開時才能推理。
   * @param {ArrayLike<number>} shown 已翻開者為棋種，未翻開者為 36 以上
   */
  observePublic(v, shown) {
    if (v.e === 'fight') {
      const other = this.isFoe(v.d) ? v.a : v.d;
      if (shown[other] >= TYPES) return;
      // 突破支援與裝甲威懾屬於當事人才知道的資訊，一律當作可能成立
      if (this.isFoe(v.d)) {
        const land = isLand(v.cell);
        const a = shown[other];
        this.keep(v.d, (t) => {
          const x = { dugIn: v.dug, city: v.city, air: BRANCH[t] === AIR && !v.parked, land };
          return clash(a, t, x) === v.r || clash(a, t, { ...x, boost: true }) === v.r
            || (t === T.ARM && clash(a, t, { ...x, deter: true }) === v.r);
        });
      } else this.onFoeAttack({ ...v, deter: false }, shown[other]);
      return;
    }
    this.observe(v, shown);
  }

  onMove(v) {
    const k = v.id - this.base;
    if (this.moves[k] < 250) this.moves[k]++;
    if (v.how === 'land' && !v.won) {
      const road = ROAD_D[v.from][v.to];
      const rail = RAIL[v.from] && RAIL[v.to] ? RAIL_D[v.from][v.to] : 255;
      this.keep(v.id, (t) => {
        if (IS_FIXED[t]) return false;
        if (road <= 2 || rail <= 3) return true;
        if (road === 3 && IS_INF[t]) return true;
        return t === T.ENG || (t === T.MEC && rail <= 4);
      });
    } else if (v.how === 'sea') {
      if (isLand(v.to)) this.keep(v.id, (t) => t === T.BB || t === T.CA);
    } else if (v.how === 'air') {
      // 偵察機與戰鬥機航程較遠；低空離線的只有直升機
      if (v.d > 6) this.keep(v.id, (t) => t === T.FTR || t === T.REC);
    } else {
      this.keep(v.id, (t) => !IS_FIXED[t]);
    }
  }

  /** 我方棋子（棋種 a 已知）攻擊未明敵棋。 */
  onMyAttack(v, a) {
    const land = isLand(v.cell);
    this.keep(v.d, (t) => {
      const x = { dugIn: v.dug, city: v.city, boost: v.boost, air: BRANCH[t] === AIR && !v.parked, land };
      if (clash(a, t, x) === v.r) return true;
      return t === T.ARM && clash(a, t, { ...x, deter: true }) === v.r;
    });
  }

  /** 未明敵棋攻擊我方棋子（棋種 d 已知）。 */
  onFoeAttack(v, d) {
    const x = {
      dugIn: v.dug, city: v.city, deter: v.deter, air: BRANCH[d] === AIR && !v.parked, land: isLand(v.cell),
    };
    this.keep(v.a, (t) => {
      if (IS_FIXED[t] && t !== T.FRT) return false;
      if (v.how === 'bomb' && t !== T.BMR) return false;
      if (v.how === 'strike' && t !== T.FTR && t !== T.HEL) return false;
      if (clash(t, d, x) === v.r) return true;
      return IS_INF[t] === 1 && clash(t, d, { ...x, boost: true }) === v.r;
    });
  }

  /**
   * 每枚敵棋屬於各棋種的機率（列：63 枚、欄：36 種）。
   * 以候選集合為支撐，反覆正規化使「每列總和為 1、每欄總和為編制枚數」。
   * @param {Float32Array|null} prior 佈陣經驗：prior[t * 289 + 西方格號]
   */
  probs(prior = null) {
    const P = new Float64Array(PER_SIDE * TYPES);
    for (let k = 0; k < PER_SIDE; k++) {
      const row = this.cand[k];
      const home = this.home[k];
      for (let t = 0; t < TYPES; t++) {
        if (!row[t]) continue;
        P[k * TYPES + t] = prior ? 0.35 + prior[t * CELLS + home] : 1;
      }
    }
    for (let it = 0; it < 30; it++) {
      for (let t = 0; t < TYPES; t++) {
        let sum = 0;
        for (let k = 0; k < PER_SIDE; k++) sum += P[k * TYPES + t];
        if (sum > 0) {
          const f = COUNT[t] / sum;
          for (let k = 0; k < PER_SIDE; k++) P[k * TYPES + t] *= f;
        }
      }
      for (let k = 0; k < PER_SIDE; k++) {
        const o = k * TYPES;
        let sum = 0;
        for (let t = 0; t < TYPES; t++) sum += P[o + t];
        if (sum > 0) for (let t = 0; t < TYPES; t++) P[o + t] /= sum;
      }
    }
    return P;
  }

  /** 依機率抽出一組完整且符合候選與編制的敵方身分。 */
  sample(P, rand) {
    const out = new Uint8Array(PER_SIDE).fill(255);
    const left = Array.from(COUNT);
    const size = this.cand.map((r) => r.reduce((a, b) => a + b, 0));
    const order = Array.from({ length: PER_SIDE }, (_, k) => k).sort((a, b) => size[a] - size[b] || rand() - 0.5);
    const stuck = [];
    for (const k of order) {
      let sum = 0;
      for (let t = 0; t < TYPES; t++) if (left[t] > 0) sum += P[k * TYPES + t] * left[t];
      if (sum <= 0) {
        stuck.push(k);
        continue;
      }
      let r = rand() * sum;
      for (let t = 0; t < TYPES; t++) {
        if (left[t] <= 0) continue;
        const w = P[k * TYPES + t] * left[t];
        if (w <= 0) continue;
        r -= w;
        if (r <= 0) {
          out[k] = t;
          left[t]--;
          break;
        }
      }
      if (out[k] === 255) stuck.push(k);
    }
    // 抽不到名額的棋子：沿增廣路徑請其他棋子讓位，保證結果合乎候選與編制
    const seat = (k, seen) => {
      for (let t = 0; t < TYPES; t++) {
        if (!this.cand[k][t] || seen[t]) continue;
        seen[t] = 1;
        if (left[t] > 0) {
          left[t]--;
          out[k] = t;
          return true;
        }
        for (let m = 0; m < PER_SIDE; m++) {
          if (out[m] === t && m !== k && seat(m, seen)) {
            out[k] = t;
            return true;
          }
        }
      }
      return false;
    };
    for (const k of stuck) {
      if (seat(k, new Uint8Array(TYPES))) continue;
      const any = left.findIndex((n) => n > 0);
      out[k] = any >= 0 ? any : T.PLT;
      if (any >= 0) left[any]--;
    }
    return out;
  }
}

/** 給玩家看的情報摘要：依機率排序的可能身分。 */
export function guesses(intel, P, id, max = 5) {
  const k = id - intel.base;
  const list = [];
  for (let t = 0; t < TYPES; t++) {
    const p = P[k * TYPES + t];
    if (p > 0.004) list.push([t, p]);
  }
  list.sort((a, b) => b[1] - a[1]);
  return { list: list.slice(0, max), total: list.length };
}
export { ROAD_D, RAIL_D };
