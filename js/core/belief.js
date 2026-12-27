// 情報推理的共同部分：每枚敵棋還可能是誰、機率各是多少、怎麼抽出一組合理的身分。
// 兩種玩法各有自己的 Intel，只負責決定每個公開事件能排除哪些可能。

export class Belief {
  /**
   * @param {number} side 觀察方；被推理的是另一方的棋子
   * @param {object} game 這個玩法的常數與函式：PER_SIDE、TYPES、CELLS、COUNT、mirror、canPlace
   */
  constructor(side, game) {
    this.side = side;
    this.game = game;
    this.base = (1 - side) * game.PER_SIDE;
    this.cand = []; // 每枚敵棋的候選棋種
    this.home = new Int16Array(game.PER_SIDE); // 起始格（以紅軍半場的座標計）
    this.moves = new Uint8Array(game.PER_SIDE); // 移動次數
    this.version = 0;
  }

  /** 由開局位置建立候選：佈陣規則是公開的。 */
  static start(S, side) {
    const it = new this(side);
    const { PER_SIDE, TYPES, mirror, canPlace } = it.game;
    for (let k = 0; k < PER_SIDE; k++) {
      const c = S.C[it.base + k];
      const home = it.base ? mirror(c) : c;
      it.home[k] = home;
      const row = new Uint8Array(TYPES);
      for (let t = 0; t < TYPES; t++) row[t] = canPlace(t, home) ? 1 : 0;
      it.cand.push(row);
    }
    return it;
  }

  toJSON() {
    return { side: this.side, cand: this.cand.map((r) => r.join('')), home: [...this.home], moves: [...this.moves] };
  }

  static fromJSON(o) {
    const it = new this(o.side);
    it.cand = o.cand.map((s) => Uint8Array.from(s, Number));
    it.home = Int16Array.from(o.home);
    it.moves = Uint8Array.from(o.moves);
    return it;
  }

  isFoe(id) {
    return id >= this.base && id < this.base + this.game.PER_SIDE;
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
    const { TYPES } = this.game;
    let left = 0;
    for (let t = 0; t < TYPES; t++) if (row[t] && test(t)) left++;
    if (!left) return;
    for (let t = 0; t < TYPES; t++) if (row[t] && !test(t)) row[t] = 0;
    this.version++;
  }

  /** 記下一次移動。 */
  step(id) {
    const k = id - this.base;
    if (this.moves[k] < 250) this.moves[k]++;
  }

  /** 正規化之前，第 k 枚敵棋屬於棋種 t 的權重。 */
  weight(k, t, prior) {
    return prior ? 0.35 + prior[t * this.game.CELLS + this.home[k]] : 1;
  }

  /**
   * 每枚敵棋屬於各棋種的機率（列：每枚棋子、欄：每種棋子）。
   * 以候選集合為支撐，反覆正規化使「每列總和為 1、每欄總和為編制枚數」。
   * @param {Float32Array|null} prior 佈陣經驗：prior[t * CELLS + 起始格]
   */
  probs(prior = null) {
    const { PER_SIDE, TYPES, COUNT } = this.game;
    const P = new Float64Array(PER_SIDE * TYPES);
    for (let k = 0; k < PER_SIDE; k++) {
      const row = this.cand[k];
      for (let t = 0; t < TYPES; t++) if (row[t]) P[k * TYPES + t] = this.weight(k, t, prior);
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
    const { PER_SIDE, TYPES, COUNT } = this.game;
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
      const t = left.findIndex((n) => n > 0);
      out[k] = t;
      left[t]--;
    }
    return out;
  }
}

/** 給玩家看的情報摘要：依機率排序的可能身分。 */
export function guesses(intel, P, id, max = 5) {
  const { TYPES } = intel.game;
  const k = id - intel.base;
  const list = [];
  for (let t = 0; t < TYPES; t++) {
    const p = P[k * TYPES + t];
    if (p > 0.004) list.push([t, p]);
  }
  list.sort((a, b) => b[1] - a[1]);
  return { list: list.slice(0, max), total: list.length };
}
