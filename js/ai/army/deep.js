// 陸軍棋的深算：依情報機率抽出一種可能的敵方身分，雙方用快速策略往下走幾步，比較結果。
// 抽樣用的全是公開資訊推得的機率，沒有讀取真實暗棋。
//
// 推演每秒要走上萬步，因此不經過規則引擎，直接在固定大小的陣列上進行；
// 勝負仍由 clash() 判定，走法與結果都和規則引擎比對過（見 test/runner.mjs）。
import { CELLS, HQS, IS_CAMP, IS_HQ, RAYS } from '../../core/army/board.js';
import { BOTH, IS_FIXED, LOSE, PER_SIDE, T, TYPES, VALUE, WIN, clash } from '../../core/army/pieces.js';
import { CLOSE, PIECE_MAX } from '../../core/army/rules.js';
import { FLAG, STEP, WORTH, aimOf, cover, digestOf, willOf } from './scene.js';
import { marchTo } from './geo.js';
import { mulberry } from '../random.js';
import { race } from '../deep.js';

/** 各棋種往前推進、回防的適合程度。 */
export const DESIRE = Float64Array.from([0.3, 0.9, 1, 0.95, 0.9, 0.8, 0.75, 0.7, 0.75, 0, 0.55, 0]);
export const DEFEND = Float64Array.from([0.8, 1, 1, 0.9, 0.8, 0.6, 0.45, 0.35, 0.15, 0, 0.9, 0]);

const PULL = 26; // 位置吸引力：緊鄰敵方軍旗時大約值幾點子力
const POWER = Float64Array.from({ length: 100 }, (_, d) => PULL * 0.76 ** d + (d === 1 ? 45 : d === 2 ? 10 : 0));
const HOLD = Float64Array.from({ length: 100 }, (_, d) => 0.6 ** d);
const NEAR = [0, 60, 30, 14, 6]; // 敵棋離軍旗還有幾步時的危急程度
const CARE = 0.7; // 快速策略在意下一步會不會被吃的程度
const HOT = 2.4; // 快速策略的隨機性
const WON = 620;

export class Runner {
  /** 準備一次思考：把雙方對彼此的看法攤成查表。 */
  constructor(S, P, foeP) {
    this.S = S;
    this.me = S.side;
    this.gone = S.cfg.mine === 'gone';
    this.last = S.cfg.rounds * 2;
    this.calm = S.cfg.quiet * 2;
    this.views = this.me === 0 ? [P, foeP] : [foeP, P]; // views[s]：s 方對另一方棋子的看法
    this.types = this.views.map((v) => digestOf(v).types);
    // aim[s]：s 方用某棋種攻擊對方某枚棋子的期望得失
    this.aim = [0, 1].map((s) => {
      const out = new Float32Array(TYPES * PER_SIDE);
      for (let u = 0; u < TYPES; u++) {
        if (IS_FIXED[u]) continue;
        for (let k = 0; k < PER_SIDE; k++) out[u * PER_SIDE + k] = aimOf(this.views[s], this.types[s], k, u, this.gone);
      }
      return out;
    });
    // kills[s]、wins[s]：同上，但只看除掉對方、以及打贏之後還站得住的機率
    const chance = (ok) => [0, 1].map((s) => {
      const out = new Float32Array(TYPES * PER_SIDE);
      for (let k = 0; k < PER_SIDE; k++) {
        for (const t of this.types[s][k]) {
          for (let u = 0; u < TYPES; u++) if (!IS_FIXED[u] && ok(clash(u, t, this.gone))) out[u * PER_SIDE + k] += this.views[s][k * TYPES + t];
        }
      }
      return out;
    });
    this.kills = chance((r) => r !== LOSE);
    this.wins = chance((r) => r === WIN);
    // 每一方想去的地方：敵方軍旗可能的所在，越近越好；己方軍旗附近則適合回防
    this.pull = [0, 1].map((s) => {
      const out = new Float32Array(CELLS);
      const odds = HQS[1 - s].map((cell) => {
        const q = S.at[cell];
        return q < 0 || (q < PER_SIDE ? 0 : 1) === s ? 0 : this.views[s][(q - (1 - s) * PER_SIDE) * TYPES + T.FLG];
      });
      HQS[1 - s].forEach((cell, h) => {
        if (odds[h] < 0.02) return;
        const way = marchTo(S.at, cell, (id) => ((id < PER_SIDE ? 0 : 1) === s ? 1 : 2));
        for (let c = 0; c < CELLS; c++) out[c] += odds[h] * POWER[way[c]];
      });
      for (let c = 0; c < CELLS; c++) {
        if (IS_CAMP[c]) out[c] += 0.8;
        if (IS_HQ[c]) out[c] = -14; // 走進大本營就不能再動
      }
      return out;
    });
    // 敵棋走到某座大本營還要幾步；知道軍旗在哪一座之後，就能判斷誰已經逼近
    this.ways = [0, 1].map((s) => HQS[s].map((cell) => marchTo(S.at, cell, (id) => ((id < PER_SIDE ? 0 : 1) === s ? 2 : 1))));
    this.stampOf = new Int32Array(PIECE_MAX * PIECE_MAX);
    this.harmOf = new Float32Array(PIECE_MAX * PIECE_MAX);
    this.world = 0;
    this.T = new Uint8Array(PIECE_MAX);
    this.C = new Int8Array(PIECE_MAX);
    this.at = new Int8Array(CELLS);
    this.known = new Uint8Array(PIECE_MAX); // 交過手的棋子，雙方大致都知道是誰
    this.near = new Int8Array(CELLS * PER_SIDE); // 每個位置被哪些敵棋控制
    this.nearN = new Uint8Array(CELLS);
    this.via = new Int8Array(CELLS * PER_SIDE); // 隔著哪一枚我方棋子才控制得到，−1 為直接控制
    this.open = new Float32Array(PIECE_MAX); // 這枚棋子讓開後，後面的友軍會多出的危險
    this.pose = new Float32Array(PIECE_MAX); // 這枚敵棋目前對我方造成的最大威脅
    this.back = new Int8Array(PIECE_MAX).fill(-1); // 每枚棋子上一步從哪裡來，免得來回踱步
  }

  /** 換一種敵方身分。 */
  deal(types) {
    this.world++;
    this.W = this.S.T.slice();
    this.W.set(types, (1 - this.me) * PER_SIDE);
    this.flag = [-1, -1];
    for (let id = 0; id < PIECE_MAX; id++) if (this.W[id] === T.FLG) this.flag[id < PER_SIDE ? 0 : 1] = this.S.C[id];
    this.way = this.flag.map((c, s) => this.ways[s][HQS[s].indexOf(c)]);
  }

  /** 棋子 e 下一步攻擊棋子 j，j 方的期望損失；j 方只憑自己所知估計。 */
  harm(e, j) {
    const { T: types, known, gone } = this;
    const t = types[j];
    const mine = j < PER_SIDE ? 0 : 1;
    const v = worthOf(t);
    const sure = known[e] || known[j];
    const at = e * PIECE_MAX + j;
    if (!sure && this.stampOf[at] === this.world) return this.harmOf[at];
    const net = (u) => {
      const r = clash(u, t, gone);
      const will = known[j] ? willOf((r === LOSE ? 0 : v) - (r === WIN ? 0 : WORTH[u]))
        : willOf(this.aim[1 - mine][u * PER_SIDE + j - mine * PER_SIDE]);
      return will * ((r === LOSE ? 0 : v) - (r === WIN ? 0 : r === BOTH ? 0.7 * WORTH[u] : 0.35 * WORTH[u]));
    };
    let loss = 0;
    if (known[e]) loss = IS_FIXED[types[e]] ? 0 : net(types[e]);
    else {
      const k = e - (1 - mine) * PER_SIDE;
      const P = this.views[mine];
      for (const u of this.types[mine][k]) if (!IS_FIXED[u]) loss += P[k * TYPES + u] * net(u);
    }
    if (loss < 0) loss = 0;
    if (!sure) {
      this.stampOf[at] = this.world;
      this.harmOf[at] = loss;
    }
    return loss;
  }

  /**
   * 記下敵棋 e 控制哪些位置。沿鐵路遇到我方棋子時再往後看一段：
   * 那枚棋子若是順著同一條線退開，或是讓了路，後面的位置仍在攻擊範圍內。
   */
  reachOf(e, from, mine) {
    const { at, near, nearN, via } = this;
    const add = (j, by) => {
      const n = j * PER_SIDE + nearN[j]++;
      near[n] = e;
      via[n] = by;
    };
    if (this.T[e] === T.ENG && this.known[e]) {
      cover(at, from, true, (j) => add(j, -1));
      return;
    }
    for (const j of STEP[from]) add(j, -1);
    for (const ray of RAYS[from]) {
      let by = -1;
      for (const j of ray) {
        add(j, by);
        const q = at[j];
        if (q < 0) continue;
        if (by >= 0 || q < mine || q >= mine + PER_SIDE) break;
        by = q;
      }
    }
  }

  /** 這一方眼中，棋子 j 走到某個位置後可能的損失。 */
  riskAt(c, j) {
    if (IS_CAMP[c]) return 0;
    let top = 0;
    const o = c * PER_SIDE;
    for (let n = 0; n < this.nearN[c]; n++) {
      const by = this.via[o + n];
      if (by >= 0 && by !== j) continue;
      const v = this.harm(this.near[o + n], j);
      if (v > top) top = v;
    }
    return top;
  }

  /** 敵棋下一步到得了這個位置嗎（假設棋子 j 不在原地）。 */
  covered(c, j) {
    const o = c * PER_SIDE;
    for (let n = 0; n < this.nearN[c]; n++) if (this.via[o + n] < 0 || this.via[o + n] === j) return true;
    return false;
  }

  /** 快速策略：看吃子得失、位置與下一步的安危，選一步棋。 */
  pick(s, rand) {
    const { T: types, C, at, near, nearN, via, open, pose, known, gone } = this;
    const mine = s * PER_SIDE;
    const base = (1 - s) * PER_SIDE;
    nearN.fill(0);
    open.fill(0);
    const way = this.way[s];
    let siege = 0;
    for (let e = base; e < base + PER_SIDE; e++) {
      pose[e] = 0;
      const from = C[e];
      if (from < 0 || IS_HQ[from]) continue;
      const fixed = IS_FIXED[types[e]];
      if (fixed && known[e]) continue;
      if (way[from] < NEAR.length) siege += NEAR[way[from]];
      this.reachOf(e, from, mine);
    }
    const pull = this.pull[s];
    const aim = this.aim[s];
    let best = -Infinity;
    let from1 = -1;
    let to1 = -1;
    // 先算出每枚敵棋造成的威脅，吃掉它就等於解除
    const risks = this.risks || (this.risks = new Float32Array(PIECE_MAX));
    for (let id = mine; id < mine + PER_SIDE; id++) {
      const c = C[id];
      if (c < 0 || IS_CAMP[c]) {
        risks[id] = 0;
        continue;
      }
      let top = 0;
      const o = c * PER_SIDE;
      for (let n = 0; n < nearN[c]; n++) {
        if (via[o + n] >= 0) continue;
        const e = near[o + n];
        const v = this.harm(e, id);
        if (v > top) top = v;
        if (v > pose[e]) pose[e] = v;
      }
      risks[id] = top;
      for (let n = 0; n < nearN[c]; n++) {
        const by = via[o + n];
        if (by < 0) continue;
        const v = this.harm(near[o + n], id) - top;
        if (v > open[by]) open[by] = v;
      }
    }
    for (let id = mine; id < mine + PER_SIDE; id++) {
      const from = C[id];
      const t = types[id];
      if (from < 0 || IS_FIXED[t] || IS_HQ[from]) continue;
      const here = pull[from] * DESIRE[t];
      // 站在軍旗門口的棋子一離開，敵棋就可能長驅直入
      const door = way[from] === 1 ? 0.3 * siege + (this.covered(from, id) ? 30 : 0) : 0;
      const r0 = risks[id] - 0.8 * open[id];
      cover(at, from, t === T.ENG, (j, q) => {
        let v;
        if (q < 0) {
          v = pull[j] * DESIRE[t] - here + CARE * (r0 - this.riskAt(j, id)) + 0.5 * siege * DEFEND[t] * (HOLD[way[j]] - HOLD[way[from]]);
          if (j === this.back[id]) v -= 2.5;
          if (!door && way[j] === 1 && siege > 0) v += 0.3 * siege + (this.covered(j, id) ? 15 : 0);
        } else {
          if (q < base || q >= base + PER_SIDE || IS_CAMP[j]) return;
          let kill; // 除掉對方的機率
          let win; // 打贏並且站上去的機率
          if (known[q]) {
            const r = clash(t, types[q], gone);
            v = (r === LOSE ? 0 : worthOf(types[q])) - (r === WIN ? 0 : WORTH[t]);
            kill = r === LOSE ? 0 : 1;
            win = r === WIN ? 1 : 0;
          } else {
            const o = t * PER_SIDE + q - base;
            v = aim[o];
            kill = this.kills[s][o];
            win = this.wins[s][o];
          }
          v += CARE * (r0 + 0.5 * kill * pose[q]) + 0.6;
          if (way[j] < NEAR.length) v += 0.5 * kill * NEAR[way[j]];
          if (win > 0.05) v += win * (pull[j] * DESIRE[t] - here - 0.8 * CARE * this.riskAt(j, id));
        }
        if (door && way[j] !== 1) v -= door;
        v += HOT * rand();
        if (v > best) {
          best = v;
          from1 = from;
          to1 = j;
        }
      });
    }
    return from1 < 0 ? -1 : from1 * CELLS + to1;
  }

  /** 依真實（抽樣）身分走一步；回傳奪旗的一方，沒有則為 −1。 */
  move(from, to) {
    const { T: types, C, at, known } = this;
    const p = at[from];
    const q = at[to];
    at[from] = -1;
    this.back[p] = from;
    if (q < 0) {
      at[to] = p;
      C[p] = to;
      return -1;
    }
    const r = clash(types[p], types[q], this.gone);
    this.cap = this.ply;
    if (r === LOSE) {
      C[p] = -1;
      known[q] = 1;
      this.shown(p);
    } else {
      C[q] = -1;
      if (r === BOTH) {
        C[p] = -1;
        at[to] = -1;
        this.shown(p);
      } else {
        at[to] = p;
        C[p] = to;
        known[p] = 1;
      }
      this.shown(q);
      if (types[q] === T.FLG) return p < PER_SIDE ? 0 : 1;
    }
    return -1;
  }

  /** 司令陣亡，軍旗亮明。 */
  shown(id) {
    if (this.T[id] !== T.CIC) return;
    const c = this.flag[id < PER_SIDE ? 0 : 1];
    if (c >= 0) this.known[this.at[c]] = 1;
  }

  /**
   * 從目前局面先走 (from, to)，再由雙方以快速策略走 depth 步，回傳對我方的價值。
   */
  run(from, to, depth, rand) {
    const { S, me } = this;
    this.T.set(this.W);
    this.C.set(S.C);
    this.at.set(S.at);
    this.known.set(S.R);
    this.back.fill(-1);
    this.ply = S.ply;
    this.cap = S.lastCap;
    let s = me;
    let won = this.move(from, to);
    for (let n = 0; ; n++) {
      if (won >= 0) return won === me ? WON - n : n - WON;
      this.ply++;
      s = 1 - s;
      if (this.ply >= this.last || this.ply - this.cap >= this.calm) {
        const gap = this.force(false);
        return Math.abs(gap) < CLOSE ? 0 : gap > 0 ? WON * 0.8 : -WON * 0.8;
      }
      if (n >= depth) break;
      const a = this.pick(s, rand);
      if (a < 0) return s === me ? -WON : WON;
      won = this.move((a / CELLS) | 0, a % CELLS);
    }
    return this.force(true);
  }

  /** 以抽樣身分計算子力差；place 為真時再加上位置。 */
  force(place) {
    const { T: types, C, me } = this;
    let v = 0;
    for (let id = 0; id < PIECE_MAX; id++) {
      const c = C[id];
      const t = types[id];
      if (c < 0 || t === T.FLG) continue;
      const s = id < PER_SIDE ? 0 : 1;
      let w = place ? WORTH[t] : VALUE[t];
      if (place) {
        if (IS_HQ[c]) w *= t === T.MIN ? 1 : 0.55;
        else if (!IS_FIXED[t]) {
          w += this.pull[s][c] * DESIRE[t];
          if (this.known[id]) w -= 0.05 * WORTH[t]; // 身分曝光會少一點用處
        }
      }
      v += s === me ? w : -w;
    }
    return v;
  }
}
const worthOf = (t) => (t === T.FLG ? FLAG : WORTH[t]);

/** 對排名前幾名的行動逐一推演並重新排序；參數與 ../deep.js 相同。 */
export function deepen({ brain, S, intel, foeP, ranked, ms = 900, rolls = 3000, top = 9, horizon = 8, weight = 0.8, margin = 30, clock }) {
  const { P } = brain.sc;
  const run = new Runner(S, P, foeP);
  return race({
    ranked, ms, rolls, top, weight, margin, clock, cap: 260,
    world: (rand) => {
      run.deal(intel.sample(P, rand));
      const seed = (rand() * 4294967296) >>> 0;
      return (f) => run.run(f.from, f.to, horizon, mulberry(seed));
    },
    rand: brain.rand,
  });
}
