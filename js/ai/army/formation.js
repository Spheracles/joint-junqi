// 陸軍棋的佈陣產生器：每枚棋子有一個「任務」，任務決定它想待在哪裡，再依人物風格微調。
// 座標一律以紅軍半場計；藍軍使用時由棋盤轉半圈，在自己眼前看起來一樣。
import { FRONT, HQS, IS_HQ, RAIL, ROAD, colOf, depthOf } from '../../core/army/board.js';
import { PIECES, T } from '../../core/army/pieces.js';
import { HOME, canPlace, packDeploy } from '../../core/army/rules.js';

/** 佈陣風格的預設值；人物只需覆寫想改的部分。 */
export const BASE_STYLE = {
  flag: 0, // 軍旗放在哪一座大本營：−1 左、+1 右
  axis: 0, // 主攻方向：−1 左翼、+1 右翼、0 隨機
  mass: 1, // 主攻兵力集中程度
  guard: 1, // 護旗程度
  decoy: 0.4, // 把地雷分到另一座大本營旁，製造假旗的程度
  bold: 0.5, // 前線放大棋的程度
  noise: 0.8, // 隨機程度
};

// 各棋種每一枚的任務，枚數與編制相同
const ROLES = {
  [T.CIC]: ['chief'],
  [T.COR]: ['spear'],
  [T.DIV]: ['spear', 'shield'],
  [T.BRG]: ['spear', 'wing'],
  [T.REG]: ['wing', 'shield'],
  [T.BAT]: ['front', 'wing'],
  [T.COM]: ['front', 'probe', 'back'],
  [T.PLT]: ['probe', 'back', 'idle'],
  [T.ENG]: ['rail', 'rail', 'back'],
  [T.MIN]: ['wall', 'wall', 'fake'],
  [T.BOM]: ['hunter', 'warden'],
};
// 位置要求嚴格的先放，其餘隨後
const ORDER = ['idle', 'wall', 'fake', 'warden', 'chief', 'spear', 'hunter', 'shield', 'probe', 'wing', 'front', 'rail', 'back'];

/** 高斯雜訊的簡單近似。 */
const jitter = (rand) => rand() + rand() + rand() - 1.5;

/**
 * 產生一份合法佈陣（佈陣字串）。
 * @param {object} style 風格
 * @param {() => number} rand 亂數
 */
export function makeFormation(style, rand) {
  const st = { ...BASE_STYLE, ...style };
  const right = rand() < 0.5 + st.flag * 0.45;
  const flag = HQS[0][right ? 1 : 0];
  const empty = HQS[0][right ? 0 : 1]; // 另一座大本營，放進去的棋子不能再動
  const axis = st.axis === 0 ? (rand() < 0.5 ? -1 : 1) : rand() < 0.5 + st.axis * 0.5 ? 1 : -1;
  const decoy = rand() < st.decoy;
  const used = new Map([[flag, T.FLG]]);

  /** 離主攻那一側的邊線幾欄：0 是最外側的鐵路。 */
  const off = (c) => (axis > 0 ? 4 - colOf(c) : colOf(c));
  const away = (c, h) => Math.abs(colOf(c) - colOf(h)) + depthOf(c);
  const hq = (c) => (IS_HQ[c] ? -9 : 0); // 進了大本營就不能動，只留給沒有用處的棋子
  const score = {
    idle: (c) => (c === empty ? 6 : 0),
    wall: (c) => (ROAD[flag].includes(c) ? 3 * st.guard : hq(c)) - 0.4 * away(c, flag),
    fake: (c) => (decoy && ROAD[empty].includes(c) ? 4 : 0) + (ROAD[flag].includes(c) ? 2.4 * st.guard : hq(c)) - 0.3 * away(c, flag),
    warden: (c) => hq(c) - 0.9 * st.guard * Math.abs(away(c, flag) - 2) - 0.3 * depthOf(c),
    chief: (c) => hq(c) - 0.9 * Math.abs(depthOf(c) - 3 - st.bold) - 0.3 * off(c) + (RAIL[c] ? 0.7 : 0),
    spear: (c) => hq(c) - 0.6 * st.mass * off(c) + 0.7 * depthOf(c) + (RAIL[c] ? 0.8 : 0) - (depthOf(c) === FRONT ? 1.6 * (1 - st.bold) : 0),
    hunter: (c) => hq(c) - 0.5 * off(c) + 0.6 * depthOf(c) + (RAIL[c] ? 0.5 : 0),
    shield: (c) => hq(c) - 0.6 * st.guard * Math.abs(away(c, flag) - 4) + 0.2 * depthOf(c),
    wing: (c) => hq(c) + 0.45 * off(c) + 0.5 * depthOf(c),
    front: (c) => hq(c) + 0.9 * depthOf(c) - 0.2 * Math.abs(off(c) - 2),
    probe: (c) => hq(c) + 1.4 * depthOf(c) - 0.15 * off(c),
    rail: (c) => hq(c) + (RAIL[c] ? 2 : 0) - 0.5 * Math.abs(depthOf(c) - 2) - 0.2 * off(c),
    back: (c) => hq(c) - 0.7 * depthOf(c) + 0.2 * away(c, flag),
  };

  const jobs = PIECES.flatMap((p) => (ROLES[p.id] || []).map((role) => [p.id, role]));
  jobs.sort((a, b) => ORDER.indexOf(a[1]) - ORDER.indexOf(b[1]) || rand() - 0.5);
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
  }
  return packDeploy([...used]);
}
