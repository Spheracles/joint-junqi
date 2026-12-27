// 陸軍棋的行軍距離：從某個位置走到目標還要幾步，把擋在路上的棋子也算進去。
import { CELLS, IS_HQ, RAYS, ROAD } from '../../core/army/board.js';

export const FAR = 99;

/** 一步之內可以從哪些位置走到 c（空棋盤）；走法左右對稱，差別只在大本營不能離開。 */
const FROM = Array.from({ length: CELLS }, (_, c) => ROAD[c].filter((i) => !IS_HQ[i]));

const buckets = Array.from({ length: FAR }, () => []);

/**
 * 由目標往回推，算出每個位置還要走幾步才到得了。
 * @param {ArrayLike<number>} at 每個位置的棋子編號，−1 為空
 * @param {number} goal 目標位置
 * @param {(id:number) => number} toll 路上這枚棋子要多花幾步才能通過
 * @param {Uint8Array} out 結果（重複使用同一塊記憶體）
 */
export function marchTo(at, goal, toll, out = new Uint8Array(CELLS)) {
  out.fill(FAR);
  out[goal] = 0;
  buckets[0].push(goal);
  for (let d = 0, left = 1; left > 0 && d < FAR - 1; d++) {
    const list = buckets[d];
    for (let n = 0; n < list.length; n++) {
      const c = list[n];
      left--;
      if (out[c] !== d) continue;
      const cost = d + 1 + (c === goal || at[c] < 0 ? 0 : toll(at[c]));
      if (cost >= FAR) continue;
      const relax = (i) => {
        if (cost < out[i]) {
          out[i] = cost;
          buckets[cost].push(i);
          left++;
        }
      };
      for (const i of FROM[c]) relax(i);
      for (const ray of RAYS[c]) {
        for (const i of ray) {
          relax(i);
          if (at[i] >= 0) break;
        }
      }
    }
    list.length = 0;
  }
  for (const list of buckets) list.length = 0;
  return out;
}

/** 空棋盤上，走到每個位置要幾步。 */
const EMPTY = new Int8Array(CELLS).fill(-1);
export const OPEN = Array.from({ length: CELLS }, (_, goal) => marchTo(EMPTY, goal, () => 0));
export const turnsTo = (from, goal) => OPEN[goal][from];
