// 靜態行軍距離（以「回合數」計，不考慮棋子阻擋），供佈陣與 AI 估算使用。
import { CELLS, LANE, LANDING, NEAR4, RAIL, ROAD, TRACK, isLand, isSea } from '../core/board.js';

function reachSets(moves) {
  return Array.from({ length: CELLS }, (_, from) => {
    const seen = new Set([from]);
    for (const [graph, max, ok] of moves) {
      if (!ok(from)) continue;
      let layer = [from];
      const visited = new Set([from]);
      for (let k = 0; k < max; k++) {
        const next = [];
        for (const c of layer) {
          for (const j of graph[c]) {
            if (visited.has(j)) continue;
            visited.add(j);
            seen.add(j);
            next.push(j);
          }
        }
        layer = next;
      }
    }
    seen.delete(from);
    return [...seen];
  });
}

function allTurns(sets) {
  const D = new Uint8Array(CELLS * CELLS).fill(99);
  for (let s = 0; s < CELLS; s++) {
    D[s * CELLS + s] = 0;
    let layer = [s];
    for (let k = 1; layer.length; k++) {
      const next = [];
      for (const c of layer) {
        for (const j of sets[c]) {
          if (D[s * CELLS + j] !== 99) continue;
          D[s * CELLS + j] = k;
          next.push(j);
        }
      }
      layer = next;
    }
  }
  return D;
}

const landSets = reachSets([[ROAD, 2, isLand], [TRACK, 3, (c) => RAIL[c] === 1]]);
/** 陸軍從 a 到 b 需要幾回合（99 表示到不了）。 */
export const LAND_TURNS = allTurns(landSets);
export const landTurns = (a, b) => LAND_TURNS[a * CELLS + b];

const seaSets = reachSets([[LANE, 3, isSea]]);
export const SEA_TURNS = allTurns(seaSets);
export const seaTurns = (a, b) => SEA_TURNS[a * CELLS + b];

/** 能登陸的艦艇：海上三格、上岸後一格。 */
const amphib = Array.from({ length: CELLS }, (_, c) => {
  const out = new Set(isSea(c) ? seaSets[c] : []);
  if (isSea(c)) {
    for (const j of [c, ...seaSets[c]]) for (const n of NEAR4[j]) if (LANDING[n]) out.add(n);
  } else if (LANDING[c]) {
    for (const n of NEAR4[c]) if (LANDING[n] || isSea(n)) out.add(n);
  }
  return [...out];
});
export const SHIP_TURNS = allTurns(amphib);
export const shipTurns = (a, b) => SHIP_TURNS[a * CELLS + b];
