// 傳統陸軍棋的棋盤：5 欄 12 列，每方 23 個兵站、5 座行營、2 座大本營。
// 欄 A–E 由左至右（c = 0..4），列 1–12 從紅軍底線數到藍軍底線（r = 0..11）。

export const COLS = 5;
export const ROWS = 12;
export const CELLS = COLS * ROWS;

export const idx = (c, r) => r * COLS + c;
export const colOf = (i) => i % COLS;
export const rowOf = (i) => (i / COLS) | 0;
export const nameOf = (i) => String.fromCharCode(65 + colOf(i)) + (rowOf(i) + 1);
export const cellOf = (s) => idx(s.charCodeAt(0) - 65, Number(s.slice(1)) - 1);
/** 把棋盤轉半圈後的位置。雙方面對面坐，同一套陣形在各自眼前看起來就一樣。 */
export const mirror = (i) => CELLS - 1 - i;

/** 離底線幾列：0 是大本營那一列，5 是前線。 */
export const depthOf = (i) => Math.min(rowOf(i), ROWS - 1 - rowOf(i));
/** 在哪一方的陣地：0 紅、1 藍。 */
export const landOf = (i) => (rowOf(i) < ROWS / 2 ? 0 : 1);
export const FRONT = 5;

// ── 位置種類 ────────────────────────────────────────────
export const IS_CAMP = new Uint8Array(CELLS); // 行營：待在裡面不會被攻擊
export const IS_HQ = new Uint8Array(CELLS); // 大本營：進去就不能再離開
export const RAIL = new Uint8Array(CELLS);
for (let i = 0; i < CELLS; i++) {
  const c = colOf(i);
  const d = depthOf(i);
  const side = c === 1 || c === 3;
  IS_CAMP[i] = (side && (d === 2 || d === 4)) || (c === 2 && d === 3) ? 1 : 0;
  IS_HQ[i] = side && d === 0 ? 1 : 0;
  RAIL[i] = d === 1 || d === FRONT || ((c === 0 || c === COLS - 1) && d > 0) ? 1 : 0;
}
export const placeOf = (i) => (IS_CAMP[i] ? '行營' : IS_HQ[i] ? '大本營' : '兵站');

/** 每一方的兩座大本營。 */
export const HQS = [[cellOf('B1'), cellOf('D1')], [cellOf('B12'), cellOf('D12')]];

// ── 相鄰關係 ────────────────────────────────────────────
/** 兩方陣地之間只有 A、C、E 三欄相通，B、D 兩欄隔著山界。 */
const crosses = (i, j) => landOf(i) === landOf(j) || (colOf(i) === colOf(j) && colOf(i) % 2 === 0);
const around = (i, diagonal) => {
  const out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const c = colOf(i) + dc;
      const r = rowOf(i) + dr;
      if ((!dr && !dc) || c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
      const j = idx(c, r);
      if (dr && dc ? diagonal(j) : crosses(i, j)) out.push(j);
    }
  }
  return out;
};
/** 走一步到得了的位置：上下左右，行營另外可以斜走。 */
export const ROAD = Array.from({ length: CELLS }, (_, i) => around(i, (j) => IS_CAMP[i] || IS_CAMP[j]));

// 鐵路：前線與第二列各一條橫線、左右兩條直線，以及前線正中央的渡口
const line = (from, to, step) => {
  const out = [];
  for (let i = from; i <= to; i += step) out.push(i);
  return out;
};
export const RAILWAYS = [
  ...[2, 6, 7, 11].map((n) => line(cellOf(`A${n}`), cellOf(`E${n}`), 1)),
  line(cellOf('A2'), cellOf('A11'), COLS), line(cellOf('E2'), cellOf('E11'), COLS), line(cellOf('C6'), cellOf('C7'), COLS),
];
/** 鐵路上相鄰的兵站，工兵轉彎時沿著它走。 */
export const TRACK = Array.from({ length: CELLS }, () => []);
/** 由每個兵站沿鐵路直行的方向，每個方向依序列出經過的兵站。 */
export const RAYS = Array.from({ length: CELLS }, () => []);
for (const way of RAILWAYS) {
  way.forEach((i, k) => {
    for (const ray of [way.slice(k + 1), way.slice(0, k).reverse()]) {
      if (!ray.length) continue;
      RAYS[i].push(ray);
      TRACK[i].push(ray[0]);
    }
  });
}
