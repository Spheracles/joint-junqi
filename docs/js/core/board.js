// 棋盤幾何：17×17、地形、鐵路、航線、設施、鄰接表。
// 欄 A–Q 由左至右（c = 0..16），列 1–17 由下至上（r = 0..16）。

export const SIZE = 17;
export const CELLS = SIZE * SIZE;

export const idx = (c, r) => r * SIZE + c;
export const colOf = (i) => i % SIZE;
export const rowOf = (i) => (i / SIZE) | 0;
export const nameOf = (i) => String.fromCharCode(65 + colOf(i)) + (rowOf(i) + 1);
export const cellOf = (s) => idx(s.charCodeAt(0) - 65, Number(s.slice(1)) - 1);
export const mirror = (i) => idx(SIZE - 1 - colOf(i), rowOf(i));

/** 棋盤距離：八方向都算一格。 */
export const cheb = (a, b) =>
  Math.max(Math.abs(colOf(a) - colOf(b)), Math.abs(rowOf(a) - rowOf(b)));

// ── 地形 ────────────────────────────────────────────────
export const WEST = 0; // 西側陸地 A–F
export const SEA = 1; // 中央海域 G–K（第 2–16 列）
export const EAST = 2; // 東側陸地 L–Q
export const BRIDGE = 3; // 跨海鐵橋 G–K 的第 1、17 列（線上版裁定）

export const TERRAIN = new Uint8Array(CELLS);
export const RAIL = new Uint8Array(CELLS);
for (let i = 0; i < CELLS; i++) {
  const c = colOf(i);
  const r = rowOf(i);
  const edge = r === 0 || r === SIZE - 1;
  TERRAIN[i] = c <= 5 ? WEST : c >= 11 ? EAST : edge ? BRIDGE : SEA;
  RAIL[i] = c === 0 || c === SIZE - 1 || edge ? 1 : 0;
}
export const isSea = (i) => TERRAIN[i] === SEA;
export const isLand = (i) => TERRAIN[i] !== SEA;

// ── 設施 ────────────────────────────────────────────────
export const CITY = 'city';
export const DEPOT = 'depot';
export const CAMP = 'camp';
export const ANCHOR = 'anchor';
export const AIRBASE = 'airbase';

export const FACILITY_NAME = {
  city: '城市',
  depot: '兵站',
  camp: '行營',
  anchor: '錨點',
  airbase: '機場',
};

const westSites = [
  [CITY, 'C13'], [CITY, 'D9'], [CITY, 'C5'],
  [DEPOT, 'E9'],
  [CAMP, 'B11'], [CAMP, 'B7'],
  [ANCHOR, 'G12'], [ANCHOR, 'G6'],
  [AIRBASE, 'A17'], [AIRBASE, 'A1'],
];

/** 20 座設施：前 10 座屬西方（紅軍），後 10 座屬東方（藍軍）。 */
export const FACILITIES = [];
for (const side of [0, 1]) {
  for (const [kind, at] of westSites) {
    const cell = side ? mirror(cellOf(at)) : cellOf(at);
    FACILITIES.push({ id: FACILITIES.length, kind, side, cell, name: nameOf(cell) });
  }
}
/** 每格對應的設施編號，沒有則為 −1。 */
export const FAC_AT = new Int8Array(CELLS).fill(-1);
for (const f of FACILITIES) FAC_AT[f.cell] = f.id;

export const kindAt = (i) => (FAC_AT[i] < 0 ? '' : FACILITIES[FAC_AT[i]].kind);
export const IS_CITY = new Uint8Array(CELLS);
export const IS_CAMP = new Uint8Array(CELLS);
export const IS_BASE = new Uint8Array(CELLS);
for (const f of FACILITIES) {
  if (f.kind === CITY) IS_CITY[f.cell] = 1;
  if (f.kind === CAMP) IS_CAMP[f.cell] = 1;
  if (f.kind === AIRBASE) IS_BASE[f.cell] = 1;
}
export const facilitiesOf = (side, kind) =>
  FACILITIES.filter((f) => f.side === side && (!kind || f.kind === kind));

// ── 航線（以資料包座標清單為準，47 個節點）────────────────
export const ROUTES = [
  ['縱向主幹', 'I2 I3 I4 I5 I6 I7 I8 I9 I10 I11 I12 I13 I14 I15 I16'],
  ['西北斜線', 'A17 B16 C15 D14 E13 F12 G11 H10 I9'],
  ['西南斜線', 'A1 B2 C3 D4 E5 F6 G7 H8 I9'],
  ['東北斜線', 'Q17 P16 O15 N14 M13 L12 K11 J10 I9'],
  ['東南斜線', 'Q1 P2 O3 N4 M5 L6 K7 J8 I9'],
].map(([name, list]) => ({ name, cells: list.split(' ').map(cellOf) }));

export const IS_NODE = new Uint8Array(CELLS);
export const NODE_NEXT = Array.from({ length: CELLS }, () => []);
for (const { cells } of ROUTES) {
  cells.forEach((c, k) => {
    IS_NODE[c] = 1;
    if (k > 0) {
      NODE_NEXT[c].push(cells[k - 1]);
      NODE_NEXT[cells[k - 1]].push(c);
    }
  });
}
export const NODES = [];
for (let i = 0; i < CELLS; i++) if (IS_NODE[i]) NODES.push(i);

// ── 鄰接表 ──────────────────────────────────────────────
const DIR4 = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const DIR8 = [...DIR4, [1, 1], [1, -1], [-1, -1], [-1, 1]];
const around = (i, dirs) => {
  const out = [];
  for (const [dc, dr] of dirs) {
    const c = colOf(i) + dc;
    const r = rowOf(i) + dr;
    if (c >= 0 && c < SIZE && r >= 0 && r < SIZE) out.push(idx(c, r));
  }
  return out;
};
export const NEAR4 = Array.from({ length: CELLS }, (_, i) => around(i, DIR4));
export const NEAR8 = Array.from({ length: CELLS }, (_, i) => around(i, DIR8));

/** 陸路：上下左右相通；行營沿襲陸軍棋，八方皆可進出。 */
export const ROAD = Array.from({ length: CELLS }, (_, i) =>
  isLand(i)
    ? NEAR8[i].filter(
        (j) => isLand(j) && (NEAR4[i].includes(j) || IS_CAMP[i] || IS_CAMP[j]),
      )
    : [],
);
/** 鐵路：A、Q 兩欄與第 1、17 列連成一圈。 */
export const TRACK = Array.from({ length: CELLS }, (_, i) =>
  RAIL[i] ? NEAR4[i].filter((j) => RAIL[j]) : [],
);
/** 海路：海格之間上下左右相通。 */
export const LANE = Array.from({ length: CELLS }, (_, i) =>
  isSea(i) ? NEAR4[i].filter(isSea) : [],
);
/** 登陸區：岸線起三格縱深（D–F、L–N 欄）與鐵橋。 */
export const LANDING = new Uint8Array(CELLS);
for (let i = 0; i < CELLS; i++) {
  const c = colOf(i);
  if (TERRAIN[i] === BRIDGE || (c >= 3 && c <= 5) || (c >= 11 && c <= 13)) LANDING[i] = 1;
}

/** 兩個航線節點之間的唯一路徑（不含起點、含終點）；不相通時為 null。 */
const airPathCache = new Map();
export function airPath(from, to) {
  if (from === to) return [];
  const key = from * CELLS + to;
  let path = airPathCache.get(key);
  if (path !== undefined) return path;
  const prev = new Map([[from, -1]]);
  const queue = [from];
  path = null;
  while (queue.length) {
    const cur = queue.shift();
    if (cur === to) {
      path = [];
      for (let p = to; p !== from; p = prev.get(p)) path.unshift(p);
      break;
    }
    for (const nx of NODE_NEXT[cur]) {
      if (!prev.has(nx)) {
        prev.set(nx, cur);
        queue.push(nx);
      }
    }
  }
  airPathCache.set(key, path);
  return path;
}

/** 各節點一次飛行範圍內可到的節點：[節點, 步數]，由近到遠。 */
export const NODE_REACH = Array.from({ length: CELLS }, () => null);
for (const n of NODES) {
  const seen = new Map([[n, 0]]);
  const queue = [n];
  const out = [];
  while (queue.length) {
    const cur = queue.shift();
    out.push([cur, seen.get(cur)]);
    for (const nx of NODE_NEXT[cur]) {
      if (!seen.has(nx)) {
        seen.set(nx, seen.get(cur) + 1);
        queue.push(nx);
      }
    }
  }
  NODE_REACH[n] = out;
}

/** 距離 d 格內（八方向）的所有格子，不含自身。 */
const discCache = [null, NEAR8];
export function disc(d) {
  if (!discCache[d]) {
    discCache[d] = Array.from({ length: CELLS }, (_, i) => {
      const out = [];
      for (let j = 0; j < CELLS; j++) if (j !== i && cheb(i, j) <= d) out.push(j);
      return out;
    });
  }
  return discCache[d];
}
