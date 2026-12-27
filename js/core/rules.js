// 規則引擎：局面、合法行動、裁判結算、勝負判定。
// 完全決定性：相同佈陣加上相同行動序列，必得相同局面（連線對戰與重播都仰賴這點）。

import {
  CELLS, FACILITIES, FAC_AT, IS_BASE, IS_CAMP, IS_CITY, IS_NODE, LANDING, LANE, NEAR4, NEAR8,
  NODE_REACH, RAIL, ROAD, TRACK, CITY, DEPOT, AIRBASE, ANCHOR, CAMP,
  airPath, cheb, colOf, disc, idx, isLand, isSea, mirror, rowOf, SIZE,
} from './board.js';
import {
  AIR, ARMY, NAVY, BRANCH, BOTH, COUNT, IS_FIXED, IS_INF, IS_WEAPON, LOSE, NONE, PER_SIDE, RANK,
  REPEL, T, TYPES, VALUE, WIN, clash,
} from './pieces.js';

export const PIECE_MAX = PER_SIDE * 2; // 126
export const TURN_SECONDS = 60;
export const MAX_VIOLATIONS = 2;

/** 線上版的數值裁定，全部集中在這裡。 */
export const RULE = {
  road: 2, // 陸路每令步數
  rail: 3, // 鐵路每令步數
  railMech: 4, // 機械化步兵鐵路步數
  sea: 3, // 海軍每令航程
  fly: { [T.FTR]: 8, [T.REC]: 8, [T.BMR]: 6, [T.HEL]: 6 },
  missile: 8, // 飛彈沿航線射程（節點數）
  lowAltitude: 2, // 直升機離開航線的距離
  heliLowRange: 4, // 直升機要離線低飛時，先沿航線最多飛幾個節點
  aaShot: 2, // 高射炮主動射擊距離
  bomb: 2, // 轟炸機投彈距離
  tag: 3, // 偵察機電子標定距離
  supplyNear: 2, // 裝甲兵「靠近兵站」的距離
  supplyTurns: 2, // 連續幾回合未補給即失效
  markPlies: 6, // 污染標記存續（雙方合計回合數，即三輪）
};

export const DEFAULT_CONFIG = { mode: 'joint', rounds: 150, quiet: 40 };

export const sideOf = (id) => (id < PER_SIDE ? 0 : 1);

// ── 佈陣 ────────────────────────────────────────────────
const DEPOT_CELL = [FACILITIES[3].cell, FACILITIES[13].cell];
const airCellsWest = ['A17', 'B16', 'A1', 'B2'];
const homeZone = (cellWest) => {
  const c = colOf(cellWest);
  const r = rowOf(cellWest);
  const name = String.fromCharCode(65 + c) + (r + 1);
  if (airCellsWest.includes(name)) return 'air';
  if (c <= 5) return 'land';
  if (c === 6 && ((r >= 3 && r <= 7) || (r >= 9 && r <= 13))) return 'sea';
  return '';
};
/** 西方可佈陣的 112 格（依格號遞增）；東方為左右鏡像。佈陣字串即依此順序。 */
export const HOME = [];
export const HOME_ZONE = [];
for (let i = 0; i < CELLS; i++) {
  const z = homeZone(i);
  if (z) {
    HOME.push(i);
    HOME_ZONE.push(z);
  }
}
export const homeCell = (side, k) => (side ? mirror(HOME[k]) : HOME[k]);

/** 某種棋子能否佈在某格（以西方座標計）。 */
export function canPlace(type, west) {
  const zone = homeZone(west);
  if (BRANCH[type] === NAVY) return zone === 'sea';
  if (BRANCH[type] === AIR) return zone === 'air';
  if (zone !== 'land') return false;
  if (type === T.FLG) return IS_CITY[west] === 1;
  if (IS_CITY[west] || IS_CAMP[west]) return IS_INF[type] === 1;
  if (IS_WEAPON[type]) return cheb(west, DEPOT_CELL[0]) <= 3 && !RAIL[west];
  if (type === T.BOM || type === T.GAS) return west !== DEPOT_CELL[0];
  if (IS_FIXED[type]) return !RAIL[west] && west !== DEPOT_CELL[0];
  return true;
}

export const EMPTY = '.';
const codeOf = (t) => t.toString(36);
export const packDeploy = (list) => {
  const chars = new Array(HOME.length).fill(EMPTY);
  for (const [west, type] of list) chars[HOME.indexOf(west)] = codeOf(type);
  return chars.join('');
};
export const unpackDeploy = (str) => {
  const out = [];
  for (let k = 0; k < HOME.length; k++) {
    if (str[k] !== EMPTY) out.push([HOME[k], parseInt(str[k], 36)]);
  }
  return out;
};
/** 檢查佈陣字串；合法時回傳空字串，否則回傳原因。 */
export function checkDeploy(str) {
  if (typeof str !== 'string' || str.length !== HOME.length) return '佈陣資料長度不符';
  const left = Array.from(COUNT);
  for (const [west, type] of unpackDeploy(str)) {
    if (!(type >= 0 && type < TYPES)) return '佈陣含有無法辨識的棋子';
    if (--left[type] < 0) return '佈陣的棋子枚數超出編制';
    if (!canPlace(type, west)) return '有棋子放在不能佈陣的位置';
  }
  return left.some((n) => n !== 0) ? '還有棋子沒有上場' : '';
}

// ── 局面 ────────────────────────────────────────────────
export class State {
  constructor() {
    this.T = new Uint8Array(PIECE_MAX); // 棋種
    this.C = new Int16Array(PIECE_MAX).fill(-1); // 所在格，−1 為陣亡
    this.R = new Uint8Array(PIECE_MAX); // 是否已翻開
    this.M = new Uint8Array(PIECE_MAX); // 是否曾經移動
    this.H = new Uint8Array(PIECE_MAX); // 連續原地回合數
    this.U = new Uint8Array(PIECE_MAX); // 裝甲兵連續未補給回合數
    this.X = new Uint8Array(PIECE_MAX); // 炮艦炮擊後尚未退離岸線
    this.D = new Uint8Array(PIECE_MAX); // 本回合已行動
    this.at = new Int16Array(CELLS).fill(-1); // 每格的棋子編號
    this.ctl = new Int8Array(FACILITIES.length); // 設施目前由誰控制
    this.ord = new Int8Array(4); // 剩餘命令：陸、海、空、（單令制）任意
    this.cap = 99; // 本回合命令總數上限
    this.bonus = 0; // 戰場轉令給的官兵命令
    this.free = 0; // 戰場部署是否已用
    this.used = 0; // 本回合已下的命令數
    this.ply = 0;
    this.side = 0;
    this.once = new Uint8Array(6); // [轉令0, 轉令1, 機降0, 機降1, 標定0, 標定1]
    this.para = new Uint8Array(2); // 下一回合受通聯癱瘓
    this.cut = new Int16Array(2); // 因轟炸斷鏈至第幾 ply
    this.marks = []; // {c, side, until}
    this.viol = new Uint8Array(2);
    this.lastCap = 0;
    this.over = null; // {w: 0|1|-1, why}
    this.cfg = DEFAULT_CONFIG;
  }

  clone() {
    const s = Object.create(State.prototype);
    s.T = this.T.slice();
    s.C = this.C.slice();
    s.R = this.R.slice();
    s.M = this.M.slice();
    s.H = this.H.slice();
    s.U = this.U.slice();
    s.X = this.X.slice();
    s.D = this.D.slice();
    s.at = this.at.slice();
    s.ctl = this.ctl.slice();
    s.ord = this.ord.slice();
    s.cap = this.cap;
    s.bonus = this.bonus;
    s.free = this.free;
    s.used = this.used;
    s.ply = this.ply;
    s.side = this.side;
    s.once = this.once.slice();
    s.para = this.para.slice();
    s.cut = this.cut.slice();
    s.marks = this.marks.length ? this.marks.slice() : [];
    s.viol = this.viol.slice();
    s.lastCap = this.lastCap;
    s.over = this.over;
    s.cfg = this.cfg;
    return s;
  }
}

export function newGame(deploys, cfg = {}) {
  const S = new State();
  S.cfg = { ...DEFAULT_CONFIG, ...cfg };
  for (const side of [0, 1]) {
    // 編號依佈陣格順序給定，與棋種無關，因此不會洩漏身分
    unpackDeploy(deploys[side]).forEach(([west, type], k) => {
      const id = side * PER_SIDE + k;
      const cell = side ? mirror(west) : west;
      S.T[id] = type;
      S.C[id] = cell;
      S.at[cell] = id;
    });
  }
  for (const f of FACILITIES) S.ctl[f.id] = f.side;
  beginTurn(S, null);
  return S;
}

/** 某方視角的局面：未翻開的敵棋只留下軍種。 */
export function viewFor(S, side) {
  const V = S.clone();
  const base = (1 - side) * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) {
    if (V.R[id]) continue;
    V.T[id] = T.U_ARMY + BRANCH[V.T[id]];
    V.U[id] = 0;
    V.X[id] = 0;
  }
  return V;
}

// ── 狀態查詢 ────────────────────────────────────────────
export const depotOf = (side) => (side ? 13 : 3);
const ANCHORS = [[6, 7], [16, 17]];
const BASES = [[8, 9], [18, 19]];
const CITIES = [[0, 1, 2], [10, 11, 12]];
const CAMPS = [[4, 5], [14, 15]];

/** 火力斷鏈：兵站被佔或剛遭戰略轟炸。 */
export const isCut = (S, side) => S.ctl[depotOf(side)] !== side || S.ply < S.cut[side];
const lost = (S, side, list) => {
  let n = 0;
  for (const f of list[side]) if (S.ctl[f] !== side) n++;
  return n;
};
export const lostAnchors = (S, side) => lost(S, side, ANCHORS);
export const lostBases = (S, side) => lost(S, side, BASES);
export const lostCities = (S, side) => lost(S, side, CITIES);
export const lostCamps = (S, side) => lost(S, side, CAMPS);

/** 停在自家機場的飛機視為地面目標，其餘皆在空中。 */
export const isParked = (S, id) => {
  const c = S.C[id];
  return IS_BASE[c] === 1 && FACILITIES[FAC_AT[c]].side === sideOf(id);
};
const suppliedArmor = (S, id) => S.T[id] === T.ARM && S.U[id] < RULE.supplyTurns;
const nearFriend = (S, cell, side, test) => {
  for (const j of NEAR8[cell]) {
    const q = S.at[j];
    if (q >= 0 && sideOf(q) === side && test(q)) return true;
  }
  return false;
};
export const inContamination = (S, cell) => {
  for (const m of S.marks) if (S.ply < m.until && cheb(m.c, cell) <= 1) return true;
  return false;
};
/** 官兵是否與「停在己方兵站上的機械化步兵」相鄰（戰場部署）。 */
export const deployBoost = (S, id) => {
  if (S.free || S.cap < 99 || !IS_INF[S.T[id]]) return false;
  const side = sideOf(id);
  for (const s of [0, 1]) {
    const f = depotOf(s);
    if (S.ctl[f] !== side) continue;
    const q = S.at[FACILITIES[f].cell];
    if (q >= 0 && q !== id && sideOf(q) === side && S.T[q] === T.MEC
      && cheb(S.C[id], FACILITIES[f].cell) === 1) return true;
  }
  return false;
};

/** 陸路步數：官兵與通訊兵相鄰 +1；火力斷鏈時武器減為 1。 */
export function roadSteps(S, id) {
  const t = S.T[id];
  const side = sideOf(id);
  if (IS_WEAPON[t] && isCut(S, side)) return 1;
  if (IS_INF[t] && t !== T.SIG && nearFriend(S, S.C[id], side, (q) => S.T[q] === T.SIG)) {
    return RULE.road + 1;
  }
  return RULE.road;
}
export const railSteps = (t) => (t === T.ENG ? 99 : t === T.MEC ? RULE.railMech : RULE.rail);
export const seaSteps = (S, side) => Math.max(1, RULE.sea - lostAnchors(S, side));
export const flyRange = (S, id) => Math.max(1, RULE.fly[S.T[id]] - 2 * lostBases(S, sideOf(id)));

/** 目前這枚棋子還有沒有命令可用。move 為 true 表示純移動。 */
export function canOrder(S, id, move = false) {
  if (S.over || sideOf(id) !== S.side) return false;
  const inf = IS_INF[S.T[id]] === 1;
  if (inf && S.bonus > 0) return true;
  if (inf && move && deployBoost(S, id)) return true;
  if (S.used >= S.cap) return false;
  if (S.cfg.mode === 'single') return S.ord[3] > 0;
  return S.ord[BRANCH[S.T[id]]] > 0;
}

function spendOrder(S, id, move) {
  const inf = IS_INF[S.T[id]] === 1;
  if (inf && move && deployBoost(S, id)) {
    S.free = 1;
    return;
  }
  // 轉令只有官兵能用，所以優先扣轉令，把一般命令留給其他棋子
  if (inf && S.bonus > 0) {
    S.bonus--;
    return;
  }
  S.ord[S.cfg.mode === 'single' ? 3 : BRANCH[S.T[id]]]--;
  S.used++;
}

// ── 合法行動 ────────────────────────────────────────────
const stamp = new Int32Array(CELLS);
let stampNow = 0;
const queueCell = new Int16Array(CELLS);
const queueStep = new Int16Array(CELLS);

/** 從 from 沿 graph 走最多 max 步；回呼 visit(cell, occupantId)。空格可續行，有棋即止。 */
function walk(S, from, graph, max, visit) {
  const now = ++stampNow;
  let head = 0;
  let tail = 0;
  queueCell[tail] = from;
  queueStep[tail++] = 0;
  stamp[from] = now;
  while (head < tail) {
    const c = queueCell[head];
    const d = queueStep[head++];
    if (d >= max) continue;
    for (const j of graph[c]) {
      if (stamp[j] === now) continue;
      stamp[j] = now;
      const q = S.at[j];
      visit(j, q, d + 1);
      if (q < 0) {
        queueCell[tail] = j;
        queueStep[tail++] = d + 1;
      }
    }
  }
}

/** 陸軍棋子能否以接觸方式攻擊 cell 上的敵棋（只用公開資訊判斷）。 */
function armyCanHit(S, id, enemy, cell) {
  const t = S.T[id];
  const inf = IS_INF[t] === 1;
  if (inf) {
    if (IS_CAMP[cell]) return false;
    if (t !== T.CHM && t !== T.ENG && S.marks.length && inContamination(S, S.C[id])) return false;
  }
  if ((t === T.MSL || t === T.ATM) && isCut(S, sideOf(id))) return false;
  if (t === T.MSL && (IS_CITY[cell] || IS_BASE[cell])) return false;
  if (BRANCH[S.T[enemy]] === AIR && !isParked(S, enemy)) return t === T.TK || t === T.MSL;
  return true;
}

function genArmy(S, id, out) {
  const t = S.T[id];
  const from = S.C[id];
  const side = sideOf(id);
  const order = canOrder(S, id, false);
  if (!IS_FIXED[t] && (order || canOrder(S, id, true))) {
    const seen = new Set();
    const visit = (j, q) => {
      if (seen.has(j)) return;
      if (q < 0) {
        seen.add(j);
        out.push({ k: 'mv', p: id, to: j });
      } else if (order && sideOf(q) !== side && armyCanHit(S, id, q, j)) {
        seen.add(j);
        out.push({ k: 'mv', p: id, to: j });
        if (t === T.MEC) out.push({ k: 'mv', p: id, to: j, ret: 1 });
      }
    };
    walk(S, from, ROAD, roadSteps(S, id), visit);
    if (RAIL[from]) walk(S, from, TRACK, railSteps(t), visit);
  }
  if (!order) return;
  if (t === T.AA) {
    for (const j of disc(RULE.aaShot)[from]) {
      const q = S.at[j];
      if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] === AIR) out.push({ k: 'aa', p: id, tg: j });
    }
  } else if (t === T.MSL) {
    if (!isCut(S, side)) genMissile(S, id, out);
  } else if (t === T.FRT) {
    for (const j of NEAR8[from]) {
      const q = S.at[j];
      if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR) out.push({ k: 'fort', p: id, tg: j });
    }
  } else if (t === T.CHM) {
    out.push({ k: 'mark', p: id });
    out.push({ k: 'purge', p: id });
  }
}

/** 飛彈可由所在格或相鄰節點升空。 */
function launchNodes(from) {
  const out = IS_NODE[from] ? [from] : [];
  for (const j of NEAR8[from]) if (IS_NODE[j]) out.push(j);
  return out;
}
/** 飛彈飛到 to 的最短航跡（含起飛節點）。 */
export function missilePath(from, to) {
  let best = null;
  for (const n of launchNodes(from)) {
    const path = airPath(n, to);
    if (path && (!best || path.length + 1 < best.length)) best = [n, ...path];
  }
  return best;
}
function genMissile(S, id, out) {
  const from = S.C[id];
  const side = sideOf(id);
  const best = new Map(); // 目標格 → [節點, 距離]
  for (const n of launchNodes(from)) {
    for (const [to, d] of NODE_REACH[n]) {
      if (d > RULE.missile) break;
      const hit = (j) => {
        const q = S.at[j];
        if (q < 0 || sideOf(q) === side || IS_CITY[j] || IS_BASE[j]) return;
        const old = best.get(j);
        if (!old || d < old[1]) best.set(j, [to, d]);
      };
      hit(to);
      for (const j of NEAR8[to]) hit(j);
    }
  }
  for (const [tg, [to]] of best) out.push({ k: 'msl', p: id, to, tg });
}

const SHELL_DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** 炮艦由 from 開火可及的陸地格（岸炮箭頭：垂直岸線、縱深兩格）。 */
export const SHELL = Array.from({ length: CELLS }, (_, i) => {
  if (!isSea(i)) return [];
  const out = [];
  for (const [dc, dr] of SHELL_DIR) {
    for (let k = 1; k <= 2; k++) {
      const c = colOf(i) + dc * k;
      const r = rowOf(i) + dr * k;
      if (c < 0 || c >= SIZE || r < 0 || r >= SIZE) break;
      const j = idx(c, r);
      if (!isLand(j)) break;
      out.push(j);
    }
  }
  return out;
});
/** 與陸地相鄰的海格。 */
export const isCoast = (i) => isSea(i) && NEAR4[i].some(isLand);

function genNavy(S, id, out) {
  if (!canOrder(S, id)) return;
  const t = S.T[id];
  const from = S.C[id];
  const side = sideOf(id);
  const lander = t === T.BB || t === T.CA;
  const shut = lostAnchors(S, side) >= 2;
  const landOn = (j, seen) => {
    if (!LANDING[j] || seen.has(j)) return;
    seen.add(j);
    const q = S.at[j];
    if (q < 0) {
      out.push({ k: 'mv', p: id, to: j });
    } else if (sideOf(q) !== side && BRANCH[S.T[q]] !== AIR && !(isLand(from) && inContamination(S, from))) {
      out.push({ k: 'mv', p: id, to: j });
    }
  };
  if (isLand(from)) {
    const seen = new Set();
    for (const j of NEAR4[from]) {
      if (isLand(j)) {
        landOn(j, seen);
      } else {
        const q = S.at[j];
        if (q < 0 || (sideOf(q) !== side && BRANCH[S.T[q]] === NAVY)) out.push({ k: 'mv', p: id, to: j });
      }
    }
    return;
  }
  const max = seaSteps(S, side);
  const seen = new Set();
  if (lander && !shut) for (const j of NEAR4[from]) if (isLand(j)) landOn(j, seen);
  walk(S, from, LANE, max, (j, q, d) => {
    if (q < 0) {
      out.push({ k: 'mv', p: id, to: j });
      if (lander && !shut && d < max) for (const n of NEAR4[j]) if (isLand(n)) landOn(n, seen);
    } else if (sideOf(q) !== side) {
      const air = BRANCH[S.T[q]] === AIR;
      if (!air || t === T.GB || t === T.DD) out.push({ k: 'mv', p: id, to: j });
    }
  });
  if (t === T.GB && !shut && !S.X[id]) {
    for (const j of SHELL[from]) {
      const q = S.at[j];
      if (q >= 0 && sideOf(q) !== side && BRANCH[S.T[q]] !== AIR) out.push({ k: 'gun', p: id, tg: j });
    }
  }
}

/** 飛機可到的位置（含留在原地）。 */
export function airStops(S, id) {
  const t = S.T[id];
  const from = S.C[id];
  const stops = [];
  if (!IS_NODE[from]) {
    // 直升機離開航線後，下一次行動必須返回航線
    for (const j of disc(RULE.lowAltitude)[from]) if (IS_NODE[j] && S.at[j] < 0) stops.push(j);
    return stops;
  }
  const range = flyRange(S, id);
  const seen = new Set();
  for (const [to, d] of NODE_REACH[from]) {
    if (d > range) break;
    if (to === from || S.at[to] < 0) {
      stops.push(to);
      seen.add(to);
    }
  }
  if (t === T.HEL) {
    const low = Math.min(range, RULE.heliLowRange);
    for (const [to, d] of NODE_REACH[from]) {
      if (d > low) break;
      for (const j of disc(RULE.lowAltitude)[to]) {
        if (seen.has(j) || IS_NODE[j] || !isLand(j) || IS_CITY[j] || S.at[j] >= 0) continue;
        seen.add(j);
        stops.push(j);
      }
    }
  }
  return stops;
}

/** 飛機停在 stop 時能否攻擊 cell 上的敵棋（只用公開資訊）。 */
function airCanHit(S, t, enemy, cell) {
  const b = BRANCH[S.T[enemy]];
  if (t === T.FTR) return !IS_CITY[cell];
  if (t === T.BMR) return b === ARMY || (b === NAVY && isLand(cell)) || (b === AIR && isParked(S, enemy));
  if (t === T.HEL) return !IS_CITY[cell] && (b === ARMY || (b === NAVY && isLand(cell)));
  return false;
}

function genAir(S, id, out) {
  if (!canOrder(S, id)) return;
  const t = S.T[id];
  const from = S.C[id];
  const side = sideOf(id);
  const stops = airStops(S, id);
  const reach = t === T.BMR ? RULE.bomb : 1;
  for (const to of stops) {
    if (to !== from) out.push({ k: 'fly', p: id, to, tg: -1 });
    for (const j of disc(reach)[to]) {
      const q = S.at[j];
      if (q < 0 || sideOf(q) === side) continue;
      if (t === T.REC) {
        if (!S.R[q]) out.push({ k: 'fly', p: id, to, tg: j });
      } else if (airCanHit(S, t, q, j)) {
        out.push({ k: 'fly', p: id, to, tg: j });
        if (t === T.BMR) {
          for (const n of NEAR4[j]) {
            const q2 = S.at[n];
            if (q2 >= 0 && sideOf(q2) !== side && isLand(n) && BRANCH[S.T[q2]] !== AIR) {
              out.push({ k: 'fly', p: id, to, tg: j, tg2: n });
            }
          }
        }
      }
    }
  }
  if (t === T.REC && !S.once[4 + side]) {
    for (const j of disc(RULE.tag)[from]) {
      const q = S.at[j];
      if (q >= 0 && sideOf(q) !== side && !S.R[q]) out.push({ k: 'tag', p: id, tg: j });
    }
  }
  if (t === T.HEL && !S.once[2 + side] && IS_NODE[from]) {
    const riders = [];
    for (const j of NEAR8[from]) {
      const q = S.at[j];
      if (q >= 0 && sideOf(q) === side && IS_INF[S.T[q]] && RANK[S.T[q]] <= 2) riders.push(q);
    }
    if (riders.length) {
      for (const to of stops) {
        if (to === from || !IS_NODE[to]) continue;
        for (const j of NEAR8[to]) {
          if (!isLand(j) || IS_CITY[j] || S.at[j] >= 0) continue;
          for (const q of riders) out.push({ k: 'drop', p: id, to, q, tg: j });
        }
      }
    }
  }
}

/** 單一棋子的所有合法行動。 */
export function actionsOf(S, id) {
  const out = [];
  if (S.over || S.C[id] < 0 || sideOf(id) !== S.side) return out;
  const b = BRANCH[S.T[id]];
  if (b === ARMY) {
    genArmy(S, id, out);
    if (S.T[id] === T.SIG && !S.once[S.side] && canRelay(S)) out.push({ k: 'relay', p: id });
  } else if (b === NAVY) genNavy(S, id, out);
  else genAir(S, id, out);
  return out;
}
const canRelay = (S) => S.cap >= 99;

/** 輪到行動的一方目前所有合法行動（不含結束回合）。 */
export function allActions(S) {
  const out = [];
  if (S.over) return out;
  const base = S.side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) {
    if (S.C[id] < 0) continue;
    const b = BRANCH[S.T[id]];
    if (b === ARMY) {
      genArmy(S, id, out);
      if (S.T[id] === T.SIG && !S.once[S.side] && canRelay(S)) out.push({ k: 'relay', p: id });
    } else if (b === NAVY) genNavy(S, id, out);
    else genAir(S, id, out);
  }
  return out;
}

const same = (a, b) =>
  a.k === b.k && a.p === b.p && (a.to ?? -1) === (b.to ?? -1) && (a.tg ?? -1) === (b.tg ?? -1)
  && (a.tg2 ?? -1) === (b.tg2 ?? -1) && (a.q ?? -1) === (b.q ?? -1) && !!a.ret === !!b.ret;
export function isLegal(S, a) {
  if (S.over) return false;
  if (a.k === 'end' || a.k === 'time' || a.k === 'resign') return true;
  if (!(a.p >= 0 && a.p < PIECE_MAX)) return false;
  return actionsOf(S, a.p).some((b) => same(a, b));
}

// ── 結算 ────────────────────────────────────────────────
function finish(S, w, why, ev) {
  if (S.over) return;
  S.over = { w, why };
  ev?.push({ e: 'over', w, why });
}

function remove(S, id, ev) {
  const cell = S.C[id];
  const side = sideOf(id);
  S.at[cell] = -1;
  S.C[id] = -1;
  S.lastCap = S.ply;
  const t = S.T[id];
  ev?.push({ e: 'dead', id, cell });
  if (t === T.FLG) {
    finish(S, 1 - side, 'flag', ev);
  } else if (t === T.CIC) {
    // 沿襲陸軍棋：總司令陣亡即亮旗
    const base = side * PER_SIDE;
    for (let q = base; q < base + PER_SIDE; q++) {
      if (S.T[q] === T.FLG && !S.R[q]) {
        S.R[q] = 1;
        ev?.push({ e: 'flagshow', id: q, cell: S.C[q], by: id });
      }
    }
  } else if (t === T.SIG) {
    S.para[1 - side] = 1;
    ev?.push({ e: 'para', side: 1 - side, by: id });
  }
}

function reveal(S, id, by, ev) {
  if (S.R[id]) return;
  S.R[id] = 1;
  ev?.push({ e: 'reveal', id, t: S.T[id], by });
}

export function fightContext(S, a, d) {
  const cell = S.C[d];
  const t = S.T[d];
  return {
    deter: suppliedArmor(S, d),
    dugIn: t === T.RIF && S.H[d] >= 1,
    city: IS_CITY[cell] === 1,
    boost: IS_INF[S.T[a]] === 1 && nearFriend(S, S.C[a], sideOf(a), (q) => suppliedArmor(S, q)),
    air: BRANCH[t] === AIR && !isParked(S, d),
    land: isLand(cell),
  };
}

/** 結算一次交戰，回傳結果代碼。how 說明攻擊方式，供紀錄與推理。 */
function fight(S, a, d, how, ev) {
  const x = fightContext(S, a, d);
  const r = clash(S.T[a], S.T[d], x);
  // boost 只有攻方知道、deter 只有守方知道，情報模組會依視角取用，介面不得顯示給對手
  ev?.push({
    e: 'fight', a, d, r, how, from: S.C[a], cell: S.C[d], city: x.city, dug: S.H[d] >= 1,
    parked: BRANCH[S.T[d]] === AIR && !x.air, boost: x.boost, deter: x.deter,
  });
  if (r === REPEL) {
    reveal(S, d, 'deter', ev);
  } else if (r === WIN) {
    remove(S, d, ev);
  } else if (r === LOSE) {
    remove(S, a, ev);
  } else if (r === BOTH) {
    remove(S, d, ev);
    if (!S.over || S.C[a] >= 0) remove(S, a, ev);
  }
  return r;
}

function takeSite(S, id, ev) {
  const cell = S.C[id];
  const f = FAC_AT[cell];
  if (f < 0) return;
  const kind = FACILITIES[f].kind;
  const b = BRANCH[S.T[id]];
  if (b === AIR || (kind === ANCHOR) !== (b === NAVY && isSea(cell))) return;
  const side = sideOf(id);
  if (S.ctl[f] !== side) {
    S.ctl[f] = side;
    ev?.push({ e: 'take', f, side });
  }
}

function place(S, id, to) {
  S.at[S.C[id]] = -1;
  S.C[id] = to;
  S.at[to] = id;
  S.M[id] = 1;
  S.D[id] = 1;
}

/** 化學偵防：敵方毒氣走進化學兵相鄰格立即解除；化學兵走近則翻開毒氣。 */
function chemCheck(S, mover, ev) {
  for (let id = 0; id < PIECE_MAX; id++) {
    if (S.T[id] !== T.CHM || S.C[id] < 0) continue;
    const side = sideOf(id);
    for (const j of NEAR8[S.C[id]]) {
      const q = S.at[j];
      if (q < 0 || sideOf(q) === side || S.T[q] !== T.GAS) continue;
      if (q === mover) {
        reveal(S, q, 'chem', ev);
        ev?.push({ e: 'neutral', id: q, cell: j, by: id });
        remove(S, q, ev);
      } else {
        reveal(S, q, 'chem', ev);
      }
    }
  }
}

/** 飛行途中的攔截：飛越高射炮即遭擊落，飛越敵戰鬥機即遭攔截。回傳是否仍存活。 */
function flyThrough(S, id, path, ev) {
  const side = sideOf(id);
  const from = S.C[id];
  for (const n of path) {
    const q = S.at[n];
    if (q < 0 || q === id || sideOf(q) === side) continue;
    const t = S.T[q];
    if (t === T.AA) {
      ev?.push({ e: 'move', id, from, to: n, how: 'air' });
      reveal(S, q, 'flak', ev);
      ev?.push({ e: 'flak', by: q, id, cell: n });
      remove(S, id, ev);
      return false;
    }
    if (t === T.FTR) {
      ev?.push({ e: 'move', id, from, to: n, how: 'air' });
      reveal(S, q, 'intercept', ev);
      ev?.push({ e: 'intercept', by: q, id, cell: n });
      const both = S.T[id] === T.FTR;
      remove(S, id, ev);
      if (both) remove(S, q, ev);
      return false;
    }
  }
  return true;
}

/** 重型機體：轟炸機停進敵高射炮 3×3 壓制區即遭擊落。 */
function flakZone(S, id, ev) {
  if (S.T[id] !== T.BMR) return true;
  const side = sideOf(id);
  for (const j of NEAR8[S.C[id]]) {
    const q = S.at[j];
    if (q >= 0 && sideOf(q) !== side && S.T[q] === T.AA) {
      reveal(S, q, 'flak', ev);
      ev?.push({ e: 'flak', by: q, id, cell: S.C[id] });
      remove(S, id, ev);
      return false;
    }
  }
  return true;
}

/** 飛機移動到 to；中途被擊落時回傳 false。 */
function flyTo(S, id, to, ev) {
  const from = S.C[id];
  S.D[id] = 1;
  if (to === from) return true;
  const path = flightPath(S, from, to);
  if (!flyThrough(S, id, path.filter((n) => n !== to), ev)) return false;
  place(S, id, to);
  ev?.push({ e: 'move', id, from, to, how: 'air', d: path.length });
  return flakZone(S, id, ev);
}

/** 飛機從 from 到 to 依序經過的格子（含終點）。直升機離線後返航，是直接飛回節點。 */
export function flightPath(S, from, to) {
  if (from === to) return [];
  if (!IS_NODE[from]) return [to];
  return IS_NODE[to] ? airPath(from, to) : lowPath(S, from, to);
}

/** 一道命令在棋盤上的路線：起點、途經節點、終點或目標。原地動作只有起點一格。 */
export function orderPath(V, a) {
  const from = V.C[a.p];
  const via = a.k === 'mv' ? [a.to] : a.k === 'fly' || a.k === 'drop' ? flightPath(V, from, a.to) : a.k === 'msl' ? missilePath(from, a.to) || [] : [];
  return [from, ...via, ...(a.tg >= 0 ? [a.tg] : [])].filter((c, i, list) => c !== list[i - 1]);
}

/** 直升機離線低飛的航跡：沿航線到離目的地最近的節點，再切入。 */
function lowPath(S, from, to) {
  let best = null;
  for (const [n, d] of NODE_REACH[from]) {
    if (d > RULE.heliLowRange) break;
    if (cheb(n, to) <= RULE.lowAltitude && (n === from || S.at[n] < 0)) {
      if (!best || d < best[1]) best = [n, d];
    }
  }
  return [...airPath(from, best ? best[0] : from), to];
}

/**
 * 執行一個行動。呼叫端須先確認合法。
 * @param {State} S 會被直接修改
 * @param {object} a 行動
 * @param {Array|null} ev 事件收集陣列；AI 模擬時傳 null
 */
export function apply(S, a, ev = null) {
  if (S.over) return S;
  const side = S.side;
  switch (a.k) {
    case 'end':
      endTurn(S, ev);
      return S;
    case 'time':
      S.viol[side]++;
      ev?.push({ e: 'viol', side, n: S.viol[side] });
      if (S.viol[side] >= MAX_VIOLATIONS) finish(S, 1 - side, 'timeout', ev);
      else endTurn(S, ev);
      return S;
    case 'resign':
      finish(S, 1 - (a.side ?? side), 'resign', ev);
      return S;
    case 'relay':
      S.once[side] = 1;
      S.bonus++;
      ev?.push({ e: 'relay', side });
      return S;
    default:
  }

  const id = a.p;
  const t = S.T[id];
  const from = S.C[id];
  const pure = a.k === 'mv' && S.at[a.to] < 0;
  spendOrder(S, id, pure);
  S.D[id] = 1;

  switch (a.k) {
    case 'mv': {
      const q = S.at[a.to];
      const how = BRANCH[t] === NAVY ? 'sea' : 'land';
      if (q < 0) {
        place(S, id, a.to);
        ev?.push({ e: 'move', id, from, to: a.to, how });
        if (t === T.GB && !isCoast(a.to)) S.X[id] = 0;
        takeSite(S, id, ev);
      } else {
        const r = fight(S, id, q, 'contact', ev);
        if (r === WIN) {
          if (a.ret && IS_INF[S.T[q]]) {
            S.M[id] = 1;
            ev?.push({ e: 'retreat', id, cell: from });
          } else {
            place(S, id, a.to);
            ev?.push({ e: 'move', id, from, to: a.to, how, won: 1 });
            if (t === T.GB && !isCoast(a.to)) S.X[id] = 0;
            takeSite(S, id, ev);
          }
        } else if (S.C[id] >= 0) {
          S.M[id] = 1;
        }
      }
      if (!S.over && BRANCH[t] === ARMY) chemCheck(S, id, ev);
      break;
    }
    case 'fly': {
      if (flyTo(S, id, a.to, ev) && a.tg >= 0) {
        const q = S.at[a.tg];
        if (t === T.REC) {
          if (q >= 0) reveal(S, q, 'recon', ev);
        } else if (q >= 0) {
          const r = fight(S, id, q, t === T.BMR ? 'bomb' : 'strike', ev);
          if (t === T.BMR && r === WIN) {
            const depot = FACILITIES[depotOf(1 - side)].cell;
            if (a.tg === depot && !S.over) {
              S.cut[1 - side] = S.ply + 2;
              ev?.push({ e: 'cut', side: 1 - side });
            }
          }
          if (t === T.BMR && !S.over && S.C[id] >= 0 && a.tg2 >= 0) {
            const q2 = S.at[a.tg2];
            if (q2 >= 0 && sideOf(q2) !== side) {
              const inf = IS_INF[S.T[q2]] || (BRANCH[S.T[q2]] === NAVY && isLand(a.tg2));
              ev?.push({ e: 'splash', id, d: q2, cell: a.tg2, hit: inf ? 1 : 0 });
              if (inf) remove(S, q2, ev);
            }
          }
        }
      }
      if (t === T.REC && S.C[id] >= 0) {
        // 地形掃描：相鄰一格的地雷、毒氣、陷阱、炮壘自動現形
        for (const j of NEAR8[S.C[id]]) {
          const q = S.at[j];
          if (q >= 0 && sideOf(q) !== side && [T.MIN, T.GAS, T.TRP, T.FRT].includes(S.T[q])) {
            reveal(S, q, 'scan', ev);
          }
        }
      }
      break;
    }
    case 'drop': {
      S.once[2 + side] = 1;
      reveal(S, id, 'drop', ev);
      if (flyTo(S, id, a.to, ev)) {
        const from2 = S.C[a.q];
        place(S, a.q, a.tg);
        ev?.push({ e: 'move', id: a.q, from: from2, to: a.tg, how: 'drop' });
        takeSite(S, a.q, ev);
        chemCheck(S, a.q, ev);
      }
      break;
    }
    case 'aa': {
      reveal(S, id, 'shot', ev);
      fight(S, id, S.at[a.tg], 'aa', ev);
      break;
    }
    case 'msl': {
      reveal(S, id, 'shot', ev);
      const path = missilePath(from, a.to) || [a.to];
      let alive = true;
      for (const n of path) {
        const q = S.at[n];
        if (n !== a.tg && q >= 0 && sideOf(q) !== side && S.T[q] === T.FTR) {
          reveal(S, q, 'intercept', ev);
          ev?.push({ e: 'intercept', by: q, id, cell: n });
          remove(S, id, ev);
          alive = false;
          break;
        }
      }
      if (alive) {
        ev?.push({ e: 'launch', id, from, to: a.to, cell: a.tg });
        fight(S, id, S.at[a.tg], 'msl', ev);
      }
      break;
    }
    case 'gun': {
      reveal(S, id, 'shot', ev);
      S.X[id] = 1;
      fight(S, id, S.at[a.tg], 'gun', ev);
      break;
    }
    case 'fort': {
      reveal(S, id, 'shot', ev);
      fight(S, id, S.at[a.tg], 'fort', ev);
      break;
    }
    case 'mark': {
      reveal(S, id, 'mark', ev);
      S.marks = S.marks.filter((m) => m.side !== side && S.ply < m.until);
      S.marks.push({ c: from, side, until: S.ply + RULE.markPlies });
      ev?.push({ e: 'mark', id, cell: from, side });
      break;
    }
    case 'purge': {
      reveal(S, id, 'purge', ev);
      const zone = zoneOf(from);
      ev?.push({ e: 'purge', id, cell: from, side });
      remove(S, id, ev);
      for (let q = 0; q < PIECE_MAX; q++) {
        if (S.T[q] === T.GAS && S.C[q] >= 0 && zoneOf(S.C[q]) === zone) {
          reveal(S, q, 'purge', ev);
          remove(S, q, ev);
        }
      }
      break;
    }
    case 'tag': {
      S.once[4 + side] = 1;
      reveal(S, S.at[a.tg], 'tag', ev);
      break;
    }
    default:
      throw new Error(`未知的行動：${a.k}`);
  }

  if (!S.over && !ordersLeft(S)) endTurn(S, ev);
  return S;
}

/** 戰區：西陸、東陸、鐵橋分別計算。 */
const zoneOf = (cell) => {
  const c = colOf(cell);
  return c <= 5 ? 0 : c >= 11 ? 2 : 1;
};

/** 本回合是否還有命令可下。 */
export function ordersLeft(S) {
  if (S.bonus > 0) return true;
  if (S.used >= S.cap) return false;
  return S.ord[0] > 0 || S.ord[1] > 0 || S.ord[2] > 0 || S.ord[3] > 0;
}

function beginTurn(S, ev) {
  const side = S.side;
  S.D.fill(0);
  S.used = 0;
  S.free = 0;
  S.bonus = 0;
  S.cap = 99;
  if (S.para[side]) {
    S.para[side] = 0;
    S.cap = 1;
  }
  const alive = [0, 0, 0];
  const base = side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) if (S.C[id] >= 0) alive[BRANCH[S.T[id]]]++;
  if (S.cfg.mode === 'single') {
    S.ord.fill(0);
    S.ord[3] = 1;
  } else {
    S.ord[0] = alive[0] > 1 ? 1 : 0; // 僅剩軍旗時沒有陸軍可動
    S.ord[1] = alive[1] ? 1 : 0;
    S.ord[2] = alive[2] ? 1 : 0;
    S.ord[3] = 0;
  }
  ev?.push({ e: 'turn', ply: S.ply, side, cap: S.cap });
}

function endTurn(S, ev) {
  const side = S.side;
  const base = side * PER_SIDE;
  const depots = [FACILITIES[3], FACILITIES[13]].filter((f) => S.ctl[f.id] === side);
  const cut = S.ply < S.cut[side];
  for (let id = base; id < base + PER_SIDE; id++) {
    if (S.C[id] < 0) continue;
    if (S.D[id]) S.H[id] = 0;
    else if (S.H[id] < 9) S.H[id]++;
    if (S.T[id] === T.ARM) {
      const fed = !cut && depots.some((f) => cheb(f.cell, S.C[id]) <= RULE.supplyNear);
      S.U[id] = fed ? 0 : Math.min(9, S.U[id] + 1);
    }
  }
  S.ply++;
  S.side = 1 - side;
  if (S.marks.length) S.marks = S.marks.filter((m) => S.ply < m.until);
  beginTurn(S, ev);
  checkVictory(S, ev);
}

/** 回合開始時檢查戰略勝負。 */
function checkVictory(S, ev) {
  const me = S.side;
  const foe = 1 - me;
  for (const s of [me, foe]) {
    if (S.ctl[depotOf(s)] !== s && lostBases(S, s) === 2 && lostAnchors(S, s) === 2) {
      finish(S, 1 - s, 'bases', ev);
      return;
    }
  }
  if (S.ctl[depotOf(foe)] === me && lostCities(S, foe) >= 2 && !isAlive(S, foe, T.CIC)) {
    finish(S, me, 'strategic', ev);
    return;
  }
  if (S.ply >= S.cfg.rounds * 2 || S.ply - S.lastCap >= S.cfg.quiet * 2) {
    const [a, b] = scores(S);
    const gap = Math.abs(a - b);
    finish(S, gap < 12 ? -1 : a > b ? 0 : 1, 'judge', ev);
    return;
  }
  if (S.cfg.light) return; // AI 模擬時略過較貴的無子可動檢查
  if (!hasMove(S)) finish(S, foe, 'stuck', ev);
}

export function isAlive(S, side, type) {
  const base = side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) if (S.T[id] === type && S.C[id] >= 0) return true;
  return false;
}

function hasMove(S) {
  const base = S.side * PER_SIDE;
  for (let id = base; id < base + PER_SIDE; id++) {
    if (S.C[id] >= 0 && actionsOf(S, id).some((a) => a.k !== 'mark' && a.k !== 'purge' && a.k !== 'relay' && a.k !== 'tag')) return true;
  }
  return false;
}

const SITE_POINTS = { [CITY]: 40, [DEPOT]: 40, [AIRBASE]: 15, [ANCHOR]: 15, [CAMP]: 10 };
/** 回合上限或久無交戰時的裁判計分：存活子力＋佔領的敵方設施。 */
export function scores(S) {
  const out = [0, 0];
  for (let id = 0; id < PIECE_MAX; id++) {
    if (S.C[id] >= 0 && S.T[id] !== T.FLG) out[sideOf(id)] += VALUE[S.T[id]];
  }
  for (const f of FACILITIES) if (S.ctl[f.id] !== f.side) out[S.ctl[f.id]] += SITE_POINTS[f.kind];
  return out;
}

export const WHY_NAME = {
  flag: '奪取軍旗',
  bases: '基地全面失陷',
  strategic: '逼降（要衝盡失、指揮鏈崩潰）',
  stuck: '無子可動',
  timeout: '違規兩次，失格判負',
  resign: '認輸',
  judge: '裁判依戰果計分',
  leave: '對手離線',
};

// ── 行動編碼（連線與重播用的精簡文字）──────────────────
const KINDS = ['mv', 'fly', 'drop', 'aa', 'msl', 'gun', 'fort', 'mark', 'purge', 'tag', 'relay', 'end', 'time', 'resign'];
const two = (n) => (n < 0 || n === undefined ? '--' : n.toString(36).padStart(2, '0'));
const un2 = (s) => (s === '--' ? -1 : parseInt(s, 36));
/** 例如 mv → "a" + 棋子 + 目的格。固定長度，方便切割。 */
export function encodeAction(a) {
  const k = KINDS.indexOf(a.k);
  const head = k.toString(36);
  if (a.k === 'end' || a.k === 'time') return head;
  if (a.k === 'resign') return a.side === undefined ? head : head + a.side; // 可在對方回合認輸，因此要記住是誰
  const parts = [head, two(a.p)];
  if (a.k === 'mv') parts.push(two(a.to), a.ret ? '1' : '0');
  else if (a.k === 'fly') parts.push(two(a.to), two(a.tg), two(a.tg2));
  else if (a.k === 'drop') parts.push(two(a.to), two(a.tg), two(a.q));
  else if (a.k === 'msl') parts.push(two(a.to), two(a.tg));
  else if (a.k === 'aa' || a.k === 'gun' || a.k === 'fort' || a.k === 'tag') parts.push(two(a.tg));
  return parts.join('');
}
export function decodeAction(str) {
  const k = KINDS[parseInt(str[0], 36)];
  if (!k) return null;
  if (k === 'end' || k === 'time') return { k };
  if (k === 'resign') return str[1] === '0' || str[1] === '1' ? { k, side: Number(str[1]) } : { k };
  const f = (n) => un2(str.slice(1 + n * 2, 3 + n * 2));
  const a = { k, p: f(0) };
  if (k === 'mv') {
    a.to = f(1);
    if (str[5] === '1') a.ret = 1;
  } else if (k === 'fly') {
    a.to = f(1);
    a.tg = f(2);
    const t2 = f(3);
    if (t2 >= 0) a.tg2 = t2;
  } else if (k === 'drop') {
    a.to = f(1);
    a.tg = f(2);
    a.q = f(3);
  } else if (k === 'msl') {
    a.to = f(1);
    a.tg = f(2);
  } else if (k === 'aa' || k === 'gun' || k === 'fort' || k === 'tag') a.tg = f(1);
  return a;
}
