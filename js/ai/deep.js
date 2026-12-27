// 深算：對排名前幾名的行動做「抽樣推演」。
// 每次依情報機率抽出一種可能的敵方身分，雙方用快速策略往下走幾步，比較結果。
// 抽樣用的全是公開資訊推得的機率，沒有讀取真實暗棋。

import { FACILITIES, isLand } from '../core/board.js';
import { ARMY, BRANCH, IS_FIXED, PER_SIDE, T, VALUE } from '../core/pieces.js';
import { PIECE_MAX, apply, sideOf, viewFor } from '../core/rules.js';
import { landTurns } from './geo.js';
import { mulberry } from './random.js';

const SITE = { city: 16, depot: 26, airbase: 9, anchor: 12, camp: 3 };

/** 以完全資訊評估推演後的局面（正值對 me 有利）。 */
export function worthOf(S, me, flagCells) {
  if (S.over) {
    if (S.over.w < 0) return 0;
    return S.over.w === me ? 620 : -620;
  }
  let v = 0;
  for (let id = 0; id < PIECE_MAX; id++) {
    const c = S.C[id];
    if (c < 0) continue;
    const t = S.T[id];
    if (t === T.FLG) continue;
    const s = sideOf(id);
    let w = VALUE[t];
    if (BRANCH[t] === ARMY && !IS_FIXED[t] && isLand(c)) {
      const d = landTurns(c, flagCells[1 - s]);
      if (d < 12) w += 16 * 0.78 ** d;
    }
    v += s === me ? w : -w;
  }
  for (const f of FACILITIES) if (S.ctl[f.id] !== f.side) v += S.ctl[f.id] === me ? SITE[f.kind] : -SITE[f.kind];
  return v;
}

/**
 * 依序淘汰式抽樣：先讓全部候選各跑幾次，再把次數集中給領先者。
 * 同一次抽樣裡，所有候選面對相同的暗棋配置與相同的亂數，比較才公平。
 *
 * @param {object} o
 * @param {Array} o.ranked rank() 的結果，會依推演結果重新排序
 * @param {(rand:() => number) => (f:object) => number} o.world 抽出一種可能，回傳「先走 f 之後的價值」
 * @param {() => number} o.rand 亂數
 * @param {number} o.ms 時間預算（毫秒）
 * @param {number} o.rolls 推演次數上限
 * @param {number} o.cap 單次推演差距的上限，避免奪旗之類的極端值淹沒其他資訊
 * @param {number} [o.trust] 樣本不多時，有多相信推演結果
 */
export function race({ ranked, world, rand, ms, rolls, top, weight, margin, cap, trust = 60, clock = () => performance.now() }) {
  const best = ranked[0];
  if (!best) return ranked;
  let pool = ranked.filter((f) => f.score > best.score - margin).slice(0, top);
  if (pool.length < 2) return ranked;
  const end = clock() + ms;
  for (const f of pool) {
    f.base = f.score;
    f.dn = 0;
    f.ds = 0;
    f.dq = 0;
    f.deep = 0;
  }
  const lead = pool[0];
  const judge = (f) => {
    if (f === lead || !f.dn) return;
    const mean = f.ds / f.dn;
    const varr = f.dn > 1 ? Math.max(1, (f.dq - f.ds * mean) / (f.dn - 1)) : 2500;
    const se2 = varr / f.dn;
    // 樣本越少、變異越大，就越相信原本的判斷
    f.deep = mean * (1 / (1 + se2 / trust));
    f.score = f.base + weight * f.deep;
  };
  let spent = 0;
  let worlds = 0;
  const phases = [1, 0.62, 0.4];
  const share = rolls / phases.length;
  outer: for (const keep of phases) {
    const size = Math.max(2, Math.ceil(pool.length * keep));
    let field = [...pool].sort((a, b) => b.score - a.score).slice(0, size);
    if (!field.includes(lead)) field = [lead, ...field];
    const loops = Math.max(2, Math.floor(share / field.length));
    for (let n = 0; n < loops; n++) {
      if (clock() > end) break outer;
      const roll = world(rand);
      let ref = 0;
      for (const f of field.sort((a, b) => (b === lead) - (a === lead))) {
        const v = roll(f);
        spent++;
        if (f === lead) {
          ref = v;
          f.dn++;
          continue;
        }
        const d = Math.max(-cap, Math.min(cap, v - ref));
        f.dn++;
        f.ds += d;
        f.dq += d * d;
      }
      worlds++;
    }
    pool.forEach(judge);
  }
  pool.forEach(judge);
  const rest = ranked.filter((f) => !pool.includes(f));
  pool = pool.sort((a, b) => b.score - a.score);
  ranked.length = 0;
  ranked.push(...pool, ...rest);
  ranked.rolls = spent;
  ranked.worlds = worlds;
  return ranked;
}

/**
 * 陸海空全域的深算。
 * @param {object} o
 * @param {Brain} o.brain 已對 S 做過 rank() 的大腦
 * @param {Brain} o.fast 推演時雙方共用的快速大腦
 * @param {object} o.S 己方視角局面
 * @param {Intel} o.intel 己方情報
 * @param {Float64Array} o.foeP 對手對我方棋子的看法（只由公開資訊推得）
 * @param {Array} o.ranked rank() 的結果
 */
export function deepen({
  brain, fast, S, intel, foeP, ranked, ms = 900, rolls = 240, top = 7, horizon = 6, weight = 0.8, margin = 26, clock,
}) {
  const me = S.side;
  const { P } = brain.sc;
  const beliefs = me === 0 ? [P, foeP] : [foeP, P];
  return race({
    ranked, ms, rolls, top, weight, margin, clock, cap: 260, rand: brain.rand,
    world: (rand) => {
      const types = intel.sample(P, rand);
      const F = S.clone();
      F.cfg = { ...S.cfg, light: 1 };
      const base = (1 - me) * PER_SIDE;
      for (let k = 0; k < PER_SIDE; k++) F.T[base + k] = types[k];
      const flags = [0, 0];
      for (let id = 0; id < PIECE_MAX; id++) if (F.T[id] === T.FLG) flags[sideOf(id)] = F.C[id];
      const seed = (rand() * 4294967296) >>> 0;
      return (f) => {
        const G = F.clone();
        apply(G, f.a);
        fast.rand = mulberry(seed);
        for (let k = 0; k < horizon && !G.over; k++) apply(G, fast.quick(viewFor(G, G.side), beliefs[G.side]));
        return worthOf(G, me, flags);
      };
    },
  });
}
