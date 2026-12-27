// 佈陣產生器：每枚棋子有一個「任務」，任務決定它想待在哪裡，再依人物風格微調。
import { NEAR4, NEAR8, RAIL, IS_CAMP, IS_CITY, IS_NODE, cellOf, cheb, colOf, rowOf } from '../core/board.js';
import { IS_INF, PIECES, T } from '../core/pieces.js';
import { HOME, canPlace, packDeploy } from '../core/rules.js';
import { landTurns } from './geo.js';

const CITY_N = cellOf('C13');
const CITY_M = cellOf('D9');
const CITY_S = cellOf('C5');
const DEPOT = cellOf('E9');
const GATE_N = cellOf('F17');
const GATE_S = cellOf('F1');
const FLAK_N = cellOf('F12');
const FLAK_S = cellOf('F6');

/** 佈陣風格的預設值；人物只需覆寫想改的部分。 */
export const BASE_STYLE = {
  flag: [1, 1.2, 1], // 軍旗放在北、中、南城的傾向
  axis: 0, // 主攻方向：+1 北橋、−1 南橋、0 隨機
  mass: 1, // 主攻兵力集中程度
  guard: 1, // 護旗程度
  coast: 1, // 海防程度
  decoy: 0.5, // 佯裝假旗城的程度
  noise: 0.9, // 隨機程度
};

// 各棋種每一枚的任務；assault＝主攻、guard＝護旗、coast＝海防、scout＝前哨……
const ROLES = {
  [T.CIC]: ['command'],
  [T.COR]: ['assault'],
  [T.LTG]: ['assault'],
  [T.DIV]: ['assault', 'guard'],
  [T.BRG]: ['assault', 'coast'],
  [T.REG]: ['assault', 'other'],
  [T.BAT]: ['other', 'coast'],
  [T.COM]: ['scout', 'other'],
  [T.PLT]: ['scout', 'scout', 'other'],
  [T.RIF]: ['city', 'city', 'coast', 'guard'],
  [T.MEC]: ['depot', 'assault', 'scout'],
  [T.ARM]: ['supply', 'supply'],
  [T.CHM]: ['guard'],
  [T.SIG]: ['relay'],
  [T.ENG]: ['assault'],
  [T.MG]: ['guard', 'other'],
  [T.TK]: ['assault', 'assault'],
  [T.ART]: ['assault', 'coast'],
  [T.AA]: ['flakN', 'flakS'],
  [T.MSL]: ['launch'],
  [T.ATM]: ['assault'],
  [T.BOM]: ['guard', 'assault'],
  [T.GAS]: ['gate', 'other'],
  [T.MIN]: ['wall', 'fake'],
  [T.TRP]: ['wall', 'gateway'],
  [T.FRT]: ['shore', 'shore'],
};

/** 高斯雜訊的簡單近似。 */
const jitter = (rand) => rand() + rand() + rand() - 1.5;

/**
 * 產生一份合法佈陣（以西方座標計的佈陣字串）。
 * @param {object} style 風格
 * @param {() => number} rand 亂數
 */
export function makeFormation(style, rand) {
  const st = { ...BASE_STYLE, ...style };
  const total = st.flag[0] + st.flag[1] + st.flag[2];
  let r = rand() * total;
  const flag = (r -= st.flag[0]) < 0 ? CITY_N : (r -= st.flag[1]) < 0 ? CITY_M : CITY_S;
  const north = st.axis === 0 ? rand() < 0.5 : rand() < 0.5 + st.axis * 0.5;
  const gate = north ? GATE_N : GATE_S;
  const otherGate = north ? GATE_S : GATE_N;
  const cities = [CITY_N, CITY_M, CITY_S].filter((c) => c !== flag);
  const fakeCity = cities[(rand() * 2) | 0];

  const used = new Map([[flag, T.FLG]]);
  const list = [[flag, T.FLG]];
  const near = (cell, test) => NEAR8[cell].reduce((n, j) => n + (used.has(j) && test(used.get(j)) ? 1 : 0), 0);
  const exposed = (c) => (colOf(c) >= 4 ? 1 : 0);

  const score = {
    command: (c) => (IS_CAMP[c] ? 4 : 0) - 0.5 * cheb(c, flag) - 1.5 * exposed(c),
    assault: (c) => -0.9 * st.mass * landTurns(c, gate) - (RAIL[c] ? 0.4 : 0) - 0.5 * near(c, () => true) * 0.2,
    scout: (c) => -0.7 * landTurns(c, gate) + 0.25 * colOf(c),
    other: (c) => -0.7 * landTurns(c, otherGate) - 0.1 * Math.abs(colOf(c) - 3),
    guard: (c) => -1.2 * st.guard * Math.abs(cheb(c, flag) - 1),
    coast: (c) => st.coast * (colOf(c) >= 4 ? 2.2 : colOf(c) - 4) - 0.18 * Math.abs(rowOf(c) - 8),
    city: (c) => (IS_CITY[c] ? 8 : -0.6 * cheb(c, flag)),
    depot: (c) => (c === DEPOT ? 8 : -cheb(c, DEPOT)),
    supply: (c) => -Math.abs(cheb(c, DEPOT) - 1.5) + 0.2 * colOf(c),
    relay: (c) => 0.7 * near(c, (t) => IS_INF[t]) - 0.25 * landTurns(c, gate) - 1.2 * exposed(c),
    flakN: (c) => -1.1 * cheb(c, FLAK_N) + (IS_NODE[c] ? 0.5 : 0),
    flakS: (c) => -1.1 * cheb(c, FLAK_S) + (IS_NODE[c] ? 0.5 : 0),
    launch: (c) => (NEAR8[c].some((j) => IS_NODE[j]) ? 2 : 0) - 1.2 * near(c, (t) => t === T.FRT),
    gate: (c) => -0.9 * cheb(c, otherGate) - (RAIL[c] ? 0.6 : 0),
    gateway: (c) => -0.7 * cheb(c, otherGate) - 0.4 * cheb(c, flag),
    wall: (c) => (NEAR4[flag].includes(c) ? 3.5 * st.guard : -cheb(c, flag)),
    fake: (c) => (NEAR4[fakeCity].includes(c) ? 3 * st.decoy : NEAR4[flag].includes(c) ? 2 * st.guard : -0.5 * cheb(c, fakeCity)),
    shore: (c) => (colOf(c) === 5 ? 3 * st.coast : -1) - 0.35 * Math.abs(rowOf(c) - 8) - 2 * near(c, (t) => t === T.FRT),
    sea: () => 0,
    air: () => 0,
  };

  // 位置要求嚴格的先放，其餘隨後
  const rank = ['city', 'wall', 'fake', 'flakN', 'flakS', 'depot', 'shore', 'launch', 'command', 'supply', 'assault',
    'gate', 'gateway', 'guard', 'coast', 'scout', 'other', 'relay', 'sea', 'air'];
  const jobs = [];
  for (const p of PIECES) {
    if (p.id === T.FLG) continue;
    for (let k = 0; k < p.count; k++) {
      const role = p.id >= T.FTR ? 'air' : p.id >= T.BB ? 'sea' : ROLES[p.id][k];
      jobs.push([p.id, role]);
    }
  }
  jobs.sort((a, b) => rank.indexOf(a[1]) - rank.indexOf(b[1]) || rand() - 0.5);
  for (const [t, role] of jobs) {
    let best = -1;
    let top = -Infinity;
    for (const c of HOME) {
      if (used.has(c) || !canPlace(t, c)) continue;
      const s = score[role](c) + st.noise * jitter(rand);
      if (s > top) {
        top = s;
        best = c;
      }
    }
    used.set(best, t);
    list.push([best, t]);
  }
  return packDeploy(list);
}
